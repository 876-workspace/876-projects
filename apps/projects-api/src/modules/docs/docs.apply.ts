import type {
  DocsApplyAttestInput,
  DocsApplyBlockedInput,
  DocsApplyInput,
  DocsApplyPageCreate,
  DocsApplyPatchInput,
  DocsApplyResult,
  DocsApplyWaiveInput,
  DocsBlockReason,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as applyRepository from './docs.apply.repository.js'
import {
  lintPatchSections,
  requiresEntityBinding,
} from './docs.content-contracts.js'
import * as repository from './docs.repository.js'
import * as revisions from './docs.revisions.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

/**
 * M13 docs_apply: the one normal Docs mutation surface. Patch writes draft
 * section snapshots (never published state), attest records
 * reviewed-no-change, blocked records a structured blocker plus a
 * Docs-debt Issue, and waive records an explicit human grant with an
 * audit row. Waivers are the only resolution that clears an obligation
 * without Docs evidence.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function resolveScope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}

function invalidRequest(param: string, description: string): ProjectsError {
  return getError('projects/invalid-request', { param, description })
}

const GENERATED_OWNER_PREFIX = 'generated-'

const DEBT_RETRY_HINT: Record<DocsBlockReason, string> = {
  'external-source-unavailable': 'Retry when the external source is reachable.',
  'generator-failed': 'Retry on the next reconciliation.',
  'revision-conflict': 'Retry immediately after re-reading docs_context.',
  'insufficient-authority': 'Escalate to an authorized actor.',
  'human-policy-review': 'Wait for human policy review.',
  'source-uncertain': 'Route to human or later-agent review.',
  'migration-required': 'Retry after the blocking migration lands.',
}

export async function applyPatch(
  organizationId: string,
  projectRef: string,
  input: DocsApplyPatchInput,
  context?: {
    tenant: { id: string }
    project: { id: string }
    transaction: Prisma.TransactionClient
  }
): Promise<ServiceResult<DocsApplyResult>> {
  const scope = context
    ? { data: context, error: null }
    : await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const transaction = context?.transaction

  for (const entityId of new Set(input.coveredEntityIds ?? [])) {
    if (
      !(await software.findEntityById(
        tenant.id,
        project.id,
        entityId,
        transaction
      ))
    )
      return {
        data: null,
        error: invalidRequest(
          'coveredEntityIds',
          'Covered entities must belong to this project.'
        ),
      }
  }

  const keys = input.sections.map((section) => section.key)
  if (new Set(keys).size !== keys.length)
    return {
      data: null,
      error: invalidRequest(
        'sections.key',
        'Patch section keys must be unique within the call.'
      ),
    }
  for (const section of input.sections) {
    for (const source of section.provenance?.sources ?? []) {
      if (
        source.sourceId &&
        !(await software.findProjectSource(
          tenant.id,
          project.id,
          source.sourceId,
          transaction
        ))
      )
        return {
          data: null,
          error: invalidRequest(
            'sections.provenance.sources.sourceId',
            'Provenance sources must belong to this Project.'
          ),
        }
    }
    if (section.provenance?.trust === 'provider-verified')
      return {
        data: null,
        error: invalidRequest(
          'sections.provenance.trust',
          'Provider verification is recorded by provider reconciliation, not supplied by an authored patch.'
        ),
      }
    if (
      section.remove &&
      (!section.sectionId || section.expectedVersion == null)
    )
      return {
        data: null,
        error: invalidRequest(
          'sections',
          'Section removal requires sectionId and expectedVersion.'
        ),
      }
    if (section.owner.startsWith(GENERATED_OWNER_PREFIX))
      return {
        data: null,
        error: invalidRequest(
          'sections.owner',
          `Section '${section.key}' claims a generated owner; only generators write generated sections.`
        ),
      }
  }

  // Assigned in the resolve branch or the deferred-create block below;
  // every path assigns before the draft write.
  let pageId!: string
  let pageKey!: string
  let pageCreated = false
  let publishedRevisionId: string | null
  let pendingCreate: DocsApplyPageCreate | null = null
  let structureVersion = 1
  if (input.createPage) {
    const spec = input.createPage
    if (
      input.sections.some(
        (section) =>
          section.sectionId || section.remove || section.expectedVersion != null
      )
    )
      return {
        data: null,
        error: invalidRequest(
          'sections',
          'A new page accepts only new sections without existing section identities or versions.'
        ),
      }
    if (!spec.summary || spec.summary.trim().length === 0) {
      return {
        data: null,
        error: invalidRequest(
          'createPage.summary',
          'A non-empty summary of up to 160 characters is required for reader pages.'
        ),
      }
    }
    if (spec.summary.trim().length > 160) {
      return {
        data: null,
        error: invalidRequest(
          'createPage.summary',
          'Docs page summary must not exceed 160 characters.'
        ),
      }
    }
    const duplicate = await applyRepository.findPageByKey(
      tenant.id,
      project.id,
      spec.key,
      transaction
    )
    if (duplicate)
      return {
        data: null,
        error: invalidRequest(
          'createPage.key',
          `Docs page '${spec.key}' already exists; use pageRef to patch it.`
        ),
      }
    if (spec.entityId) {
      const entity = await software.findEntityById(
        tenant.id,
        project.id,
        spec.entityId,
        transaction
      )
      if (!entity)
        return {
          data: null,
          error: invalidRequest(
            'createPage.entityId',
            `Software Entity ${spec.entityId} does not exist in this project.`
          ),
        }
    }
    let parentId = spec.parentPageId
    const ancestors = new Set<string>()
    const ancestorTitles: string[] = []
    while (parentId) {
      if (ancestors.has(parentId) || ancestors.size >= 4)
        return {
          data: null,
          error: invalidRequest(
            'createPage.parentPageId',
            'Docs hierarchy must be acyclic and no deeper than four levels below the root.'
          ),
        }
      ancestors.add(parentId)
      const parent = await repository.resolvePageRef(
        tenant.id,
        project.id,
        parentId,
        transaction
      )
      if (!parent)
        return {
          data: null,
          error: invalidRequest(
            'createPage.parentPageId',
            `Parent Docs page ${spec.parentPageId} could not be found.`
          ),
        }
      parentId = parent.page.parentPageId
      ancestorTitles.push(parent.page.title)
    }
    if (!spec.entityId && requiresEntityBinding(spec.mode, ancestorTitles))
      return {
        data: null,
        error: invalidRequest(
          'createPage.entityId',
          'Reference, product, Developer, Operations and system Architecture pages require a Software Entity binding.'
        ),
      }
    // Creation is deferred until the lint below passes: a rejected patch
    // leaves no page, no draft, and no entity depth change behind.
    pendingCreate = spec
    pageCreated = true
    publishedRevisionId = null
  } else {
    const resolved = await repository.resolvePageRef(
      tenant.id,
      project.id,
      input.pageRef as string,
      transaction
    )
    if (!resolved)
      return { data: null, error: getError('projects/docs-page-not-found') }
    pageId = resolved.page.id
    pageKey = resolved.page.key
    publishedRevisionId = resolved.page.publishedRevisionId
    structureVersion = resolved.page.structureVersion
  }

  const lint = lintPatchSections(
    input.sections
      .filter((section) => !section.remove)
      .map((section) => ({
        key: section.key,
        title: section.title,
        bodyMarkdown: section.bodyMarkdown,
      }))
  )
  if (lint.errors.length > 0)
    return {
      data: null,
      error: invalidRequest(
        'sections',
        lint.errors
          .map((finding) => `Section '${finding.key}': ${finding.message}`)
          .join(' ')
      ),
    }

  if (pendingCreate) {
    const spec = pendingCreate
    const now = BigInt(nowUnixSeconds())
    const created = await applyRepository.createPage(
      {
        id: generateId('docsPage'),
        tenantId: tenant.id,
        projectId: project.id,
        key: spec.key,
        title: spec.title,
        summary: spec.summary ?? null,
        entityId: spec.entityId ?? null,
        mode: spec.mode,
        audience: spec.audience,
        visibility: spec.visibility,
        lifecycle: 'active',
        parentPageId: spec.parentPageId ?? null,
        navigationOrder: spec.navigationOrder ?? null,
        publishedRevisionId: null,
        createdAt: now,
        updatedAt: now,
      },
      transaction
    )
    if (!created)
      return {
        data: null,
        error: invalidRequest(
          'createPage.parentPageId',
          'The parent changed or the proposed hierarchy exceeds the depth limit.'
        ),
      }
    pageId = created.id
    pageKey = created.key
    // A fresh page moves its entity from stub to outline; first
    // publication advances it to documented (docs.merge).
    if (spec.entityId)
      await software.setEntityDocDepth(
        tenant.id,
        project.id,
        spec.entityId,
        'outline',
        created.id,
        transaction
      )
  }

  const current = await revisions.getPageSections(
    tenant.id,
    pageId,
    transaction
  )
  const byId = new Map(current.map((section) => [section.id, section]))
  const byKey = new Map(current.map((section) => [section.key, section]))
  for (const section of input.sections) {
    if (section.sectionId && !byId.has(section.sectionId))
      return {
        data: null,
        error: invalidRequest(
          'sections.sectionId',
          'The section must belong to this Docs page.'
        ),
      }
    const match =
      (section.sectionId ? byId.get(section.sectionId) : undefined) ??
      byKey.get(section.key)
    if (
      match &&
      (match.owner.startsWith(GENERATED_OWNER_PREFIX) ||
        match.generatedSource?.generator === 'error-catalog')
    )
      return {
        data: null,
        error: invalidRequest(
          'sections.key',
          `Section '${section.key}' is generator-owned (${match.owner}); agents patch authored sections only.`
        ),
      }
    if (match && section.expectedVersion == null)
      return {
        data: null,
        error: invalidRequest(
          'sections.expectedVersion',
          'Editing an existing section requires its observed version from docs_context.'
        ),
      }
    if (
      section.expectedVersion !== null &&
      section.expectedVersion !== undefined
    ) {
      if (!match || match.version !== section.expectedVersion)
        return {
          data: null,
          error: getError('projects/docs-section-conflict'),
        }
    }
  }

  const open = input.runId
    ? await revisions.getDraftForRun(
        tenant.id,
        project.id,
        pageId,
        input.runId,
        transaction
      )
    : null
  const now = BigInt(nowUnixSeconds())
  const saved = await applyRepository.upsertDraftSections(
    open ? open.revision.id : null,
    {
      id: generateId('docsRevision'),
      tenantId: tenant.id,
      projectId: project.id,
      pageId,
      state: 'draft',
      runId: input.runId,
      executionId: input.executionId ?? null,
      branch: input.branch ?? null,
      pullRequestUrl: input.pullRequestUrl ?? null,
      baseRevision: publishedRevisionId,
      headRevision: null,
      mergeRevision: null,
      draftedByKind: input.draftedBy.kind,
      draftedById: input.draftedBy.id,
      reason: input.reason ?? null,
      reparent: input.parentPageId !== undefined,
      parentPageId: input.parentPageId ?? null,
      createdAt: now,
      publishedAt: null,
    },
    input.sections.map((section) => {
      const match =
        (section.sectionId ? byId.get(section.sectionId) : undefined) ??
        byKey.get(section.key)
      return {
        id: generateId('docsRevisionSection'),
        sectionId: match?.id ?? section.sectionId ?? null,
        key: section.key,
        title: section.title,
        order: section.order,
        owner: section.owner,
        bodyMarkdown: section.bodyMarkdown,
        contentFormat: section.contentFormat,
        contentJson: undefined,
        ...(section.provenance ? { provenance: section.provenance } : {}),
        version: (match?.version ?? 0) + 1,
        removed: section.remove === true,
      }
    }),
    pageCreated ? structureVersion : input.expectedStructureVersion,
    input.coveredEntityIds,
    transaction
  )
  if (!saved)
    return { data: null, error: getError('projects/docs-draft-conflict') }
  const savedByKey = new Map(saved.sections.map((row) => [row.key, row]))
  return {
    data: {
      object: 'projects.docs-apply',
      operation: 'patch',
      pageId,
      pageKey,
      pageCreated,
      revisionId: saved.revision.id,
      revisionState: 'draft',
      sections: input.sections.map((section) => {
        const row = savedByKey.get(section.key)
        return {
          key: section.key,
          sectionId: row?.sectionId ?? null,
          version: row?.version ?? 1,
        }
      }),
      warnings: lint.warnings,
    },
    error: null,
  }
}

async function applyAttest(
  organizationId: string,
  projectRef: string,
  input: DocsApplyAttestInput
): Promise<ServiceResult<DocsApplyResult>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const obligation = await applyRepository.getObligation(
    tenant.id,
    project.id,
    input.obligationId
  )
  if (!obligation)
    return { data: null, error: getError('projects/docs-obligation-not-found') }
  if (obligation.runId !== input.runId)
    return {
      data: null,
      error: invalidRequest(
        'runId',
        'Attestation must come from the Run that incurred the obligation.'
      ),
    }
  if (obligation.state !== 'open')
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is already ${obligation.state}.`
      ),
    }
  const now = BigInt(nowUnixSeconds())
  const created = await applyRepository.attestObligation(
    tenant.id,
    project.id,
    obligation.id,
    {
      id: generateId('docsAttestation'),
      tenantId: tenant.id,
      projectId: project.id,
      obligationId: obligation.id,
      sectionKeys: input.sectionKeys,
      reason: input.reason,
      sourceRevision: input.sourceRevision,
      fingerprintReviewed: input.fingerprintReviewed ?? null,
      actorKind: input.actor.kind,
      actorId: input.actor.id,
      createdAt: now,
    },
    now
  )
  if (!created)
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is no longer open.`
      ),
    }
  return {
    data: {
      object: 'projects.docs-apply',
      operation: 'attest',
      obligationId: obligation.id,
      attestationId: created.id,
      state: 'attested',
    },
    error: null,
  }
}

async function applyBlocked(
  organizationId: string,
  projectRef: string,
  input: DocsApplyBlockedInput
): Promise<ServiceResult<DocsApplyResult>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const obligation = await applyRepository.getObligation(
    tenant.id,
    project.id,
    input.obligationId
  )
  if (!obligation)
    return { data: null, error: getError('projects/docs-obligation-not-found') }
  if (obligation.runId !== input.runId)
    return {
      data: null,
      error: invalidRequest(
        'runId',
        'Blocked state must come from the Run that incurred the obligation.'
      ),
    }
  if (obligation.state !== 'open')
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is already ${obligation.state}.`
      ),
    }
  const blocked = await applyRepository.blockObligation(
    tenant.id,
    project.id,
    obligation.id,
    BigInt(nowUnixSeconds())
  )
  if (!blocked)
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is no longer open.`
      ),
    }
  const detail = input.detail ? `\n\n${input.detail}` : ''
  const debt = await issues.create(organizationId, {
    projectId: project.id,
    title:
      `Docs debt: Tier ${obligation.tier} ${obligation.impactKind} blocked (${input.blockReason})`.slice(
        0,
        300
      ),
    description:
      `Docs obligation ${obligation.id} blocked: ${input.blockReason}.\n\n` +
      `- Originating Run: ${obligation.runId}\n` +
      `- Originating Issue: ${obligation.issueId ?? 'none'}\n` +
      `- Entity: ${obligation.entityId}\n` +
      `- Page: ${obligation.pageId ?? 'none yet'}\n` +
      `- Sections: ${obligation.sectionKeys.join(', ') || 'none'}\n` +
      `- Tier: ${obligation.tier} (${obligation.impactKind})\n` +
      `- Source revision: ${obligation.sourceRevision}\n` +
      `- Source fingerprint: ${obligation.sourceFingerprint ?? 'none'}\n` +
      `- Retry: ${DEBT_RETRY_HINT[input.blockReason]}` +
      detail,
  })
  if (debt.error) return { data: null, error: debt.error }
  return {
    data: {
      object: 'projects.docs-apply',
      operation: 'blocked',
      obligationId: obligation.id,
      debtIssueId: debt.data.id,
      state: 'blocked',
    },
    error: null,
  }
}

async function applyWaive(
  organizationId: string,
  projectRef: string,
  input: DocsApplyWaiveInput
): Promise<ServiceResult<DocsApplyResult>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  if (input.grantedBy.kind !== 'user')
    return {
      data: null,
      error: invalidRequest(
        'grantedBy',
        'Waivers require a human grant. Executions cannot waive obligations.'
      ),
    }
  const obligation = await applyRepository.getObligation(
    tenant.id,
    project.id,
    input.obligationId
  )
  if (!obligation)
    return { data: null, error: getError('projects/docs-obligation-not-found') }
  if (obligation.runId !== input.runId)
    return {
      data: null,
      error: invalidRequest(
        'runId',
        'Waivers must come from the Run that incurred the obligation.'
      ),
    }
  if (obligation.state !== 'open')
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is already ${obligation.state}.`
      ),
    }
  const now = BigInt(nowUnixSeconds())
  const created = await applyRepository.waiveObligation(
    tenant.id,
    project.id,
    obligation.id,
    {
      id: generateId('docsWaiver'),
      tenantId: tenant.id,
      projectId: project.id,
      obligationId: obligation.id,
      pageId: obligation.pageId,
      reason: input.reason,
      grantedByKind: input.grantedBy.kind,
      grantedById: input.grantedBy.id,
      createdAt: now,
    },
    now
  )
  if (!created)
    return {
      data: null,
      error: invalidRequest(
        'obligationId',
        `Obligation ${obligation.id} is no longer open.`
      ),
    }
  return {
    data: {
      object: 'projects.docs-apply',
      operation: 'waive',
      obligationId: obligation.id,
      waiverId: created.id,
      state: 'waived',
    },
    error: null,
  }
}

export async function applyDocsOperation(
  organizationId: string,
  projectRef: string,
  input: DocsApplyInput
): Promise<ServiceResult<DocsApplyResult>> {
  switch (input.operation) {
    case 'patch':
      return applyPatch(organizationId, projectRef, input)
    case 'attest':
      return applyAttest(organizationId, projectRef, input)
    case 'blocked':
      return applyBlocked(organizationId, projectRef, input)
    case 'waive':
      return applyWaive(organizationId, projectRef, input)
  }
}
