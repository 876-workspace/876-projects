import type {
  DocsDraftCreateInput,
  DocsDraftDiff,
  DocsRevision,
} from '@876/projects/contracts'
import {
  docsPublicationEvidenceSchema,
  type DocsPublicationBoundary,
  type DocsSourceEvidence,
} from '@876/projects/contracts'
import { PublicationEvidenceError } from './docs.publication.repository.js'
import type { DocsRevision as DocsRevisionRow } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as software from '../software/index.js'
import * as repository from './docs.repository.js'
import * as revisions from './docs.revisions.repository.js'
import { syncDecisionMentions } from '../delivery/delivery.decision-references.js'

/**
 * M9 draft-until-merge: Docs written during implementation stay draft until
 * the code merges. Normal reads resolve through the published revision only
 * (see `latestRevision`); drafts surface exclusively through the reviewer
 * view and merge promotion below. HTTP for these operations lands with
 * M13 (mutations) and M16 (reviewer UI); M18 wires merge promotion to the
 * merge trigger and run close to draft discard.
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

function serializeRevision(row: DocsRevisionRow): DocsRevision {
  return {
    object: 'projects.docs-revision',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    pageId: row.pageId,
    state: row.state as DocsRevision['state'],
    runId: row.runId,
    executionId: row.executionId,
    branch: row.branch,
    pullRequestUrl: row.pullRequestUrl,
    baseRevision: row.baseRevision,
    headRevision: row.headRevision,
    mergeRevision: row.mergeRevision,
    publicationBoundary:
      row.publicationBoundary as DocsRevision['publicationBoundary'],
    publicationRevision: row.publicationRevision,
    publicationEvidence: row.publicationEvidence
      ? docsPublicationEvidenceSchema.parse(row.publicationEvidence)
      : null,
    draftedBy: {
      kind: row.draftedByKind as 'execution' | 'user',
      id: row.draftedById,
    },
    reason: row.reason,
    createdAt: Number(row.createdAt),
    publishedAt: row.publishedAt === null ? null : Number(row.publishedAt),
  }
}

export type DiffSection = {
  key: string
  title: string
  bodyMarkdown: string | null
}

/** Section-level draft diff: added, removed, changed, or unchanged by key. */
export function diffRevisionSections(
  base: DiffSection[],
  draft: DiffSection[]
): DocsDraftDiff[] {
  const before = new Map(base.map((section) => [section.key, section]))
  const after = new Map(draft.map((section) => [section.key, section]))
  const keys = [...new Map([...before, ...after]).keys()].sort()
  return keys.map((key) => {
    const oldSection = before.get(key)
    const newSection = after.get(key)
    if (!oldSection && newSection)
      return {
        key,
        change: 'added' as const,
        beforeTitle: null,
        afterTitle: newSection.title,
        beforeBody: null,
        afterBody: newSection.bodyMarkdown,
      }
    if (oldSection && !newSection)
      return {
        key,
        change: 'removed' as const,
        beforeTitle: oldSection.title,
        afterTitle: null,
        beforeBody: oldSection.bodyMarkdown,
        afterBody: null,
      }
    if (
      oldSection &&
      newSection &&
      (oldSection.title !== newSection.title ||
        oldSection.bodyMarkdown !== newSection.bodyMarkdown)
    )
      return {
        key,
        change: 'changed' as const,
        beforeTitle: oldSection.title,
        afterTitle: newSection.title,
        beforeBody: oldSection.bodyMarkdown,
        afterBody: newSection.bodyMarkdown,
      }
    return {
      key,
      change: 'unchanged' as const,
      beforeTitle: oldSection?.title ?? null,
      afterTitle: newSection?.title ?? null,
      beforeBody: oldSection?.bodyMarkdown ?? null,
      afterBody: newSection?.bodyMarkdown ?? null,
    }
  })
}

export async function createDraft(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  input: DocsDraftCreateInput
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const resolved = await repository.resolvePageRef(
    tenant.id,
    project.id,
    pageRef
  )
  if (!resolved)
    return { data: null, error: getError('projects/docs-page-not-found') }
  const keys = input.sections.map((section) => section.key)
  if (new Set(keys).size !== keys.length)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'sections.key',
        description: 'Draft section keys must be unique within the page.',
      }),
    }
  const open = await revisions.getDraftForRun(
    tenant.id,
    project.id,
    resolved.page.id,
    input.runId
  )
  if (open)
    return { data: null, error: getError('projects/docs-draft-conflict') }

  const now = BigInt(nowUnixSeconds())
  const current = await revisions.getPageSections(tenant.id, resolved.page.id)
  const byId = new Map(current.map((section) => [section.id, section]))
  const byKey = new Map(current.map((section) => [section.key, section]))
  const created = await revisions.createDraft(
    {
      id: generateId('docsRevision'),
      tenantId: tenant.id,
      projectId: project.id,
      pageId: resolved.page.id,
      state: 'draft',
      runId: input.runId,
      executionId: input.executionId ?? null,
      branch: input.branch ?? null,
      pullRequestUrl: input.pullRequestUrl ?? null,
      baseRevision: resolved.page.publishedRevisionId,
      headRevision: null,
      mergeRevision: null,
      draftedByKind: input.draftedBy.kind,
      draftedById: input.draftedBy.id,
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
        version: (match?.version ?? 0) + 1,
      }
    }),
    input.expectedStructureVersion
  )
  if (!created)
    return { data: null, error: getError('projects/docs-draft-conflict') }
  return { data: serializeRevision(created.revision), error: null }
}

export async function publishDraft(
  organizationId: string,
  projectRef: string,
  revisionId: string,
  input: {
    mergeRevision: string | null
    headRevision?: string | null
    publicationBoundary?: DocsPublicationBoundary
    publicationRevision?: string | null
    source?: DocsSourceEvidence
    sourceId?: string
  },
  actor?: {
    userId: string | null
    executionId: string | null
  }
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const found = await revisions.getRevisionWithSections(
    tenant.id,
    project.id,
    revisionId
  )
  if (!found)
    return {
      data: null,
      error: getError('projects/docs-revision-not-found'),
    }
  let published: Awaited<ReturnType<typeof revisions.publishRevision>>
  try {
    published = await revisions.publishRevision(
      tenant.id,
      project.id,
      found.revision.pageId,
      revisionId,
      {
        mergeRevision: input.mergeRevision,
        headRevision: input.headRevision ?? null,
        source: input.source,
        sourceId: input.sourceId,
        ...(input.publicationBoundary
          ? {
              publicationBoundary: input.publicationBoundary,
              publicationRevision: input.publicationRevision ?? null,
            }
          : {}),
        now: BigInt(nowUnixSeconds()),
      }
    )
  } catch (error) {
    if (!(error instanceof PublicationEvidenceError)) throw error
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: error.message,
      }),
    }
  }
  if (!published)
    return {
      data: null,
      error: getError('projects/docs-draft-conflict'),
    }
  if (input.publicationBoundary) {
    const page = await repository.resolvePageRef(
      tenant.id,
      project.id,
      found.revision.pageId
    )
    if (page?.page.entityId)
      await software.setEntityDocDepth(
        tenant.id,
        project.id,
        page.page.entityId,
        'documented',
        page.page.id
      )
  }

  const markdown = published.sections
    .map((s) => s.bodyMarkdown ?? '')
    .join('\n\n')

  const effectiveActor = actor ?? {
    userId:
      found.revision.draftedByKind === 'user'
        ? found.revision.draftedById
        : null,
    executionId:
      found.revision.executionId ??
      (found.revision.draftedByKind === 'execution'
        ? found.revision.draftedById
        : null),
  }

  await syncDecisionMentions(
    tenant.id,
    {
      targetType: 'doc',
      targetId: found.revision.pageId,
      projectId: project.id,
      planId: null,
      markdown,
      relation: 'documents',
    },
    effectiveActor
  )

  return { data: serializeRevision(published.revision), error: null }
}

export async function discardDraft(
  organizationId: string,
  projectRef: string,
  revisionId: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const found = await revisions.getRevisionWithSections(
    tenant.id,
    project.id,
    revisionId
  )
  if (!found)
    return {
      data: null,
      error: getError('projects/docs-revision-not-found'),
    }
  if (found.revision.state !== 'draft')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'state',
        description: `Only draft revisions discard; ${revisionId} is ${found.revision.state}.`,
      }),
    }
  const discarded = await revisions.discardRevision(
    tenant.id,
    project.id,
    revisionId
  )
  if (!discarded)
    return {
      data: null,
      error: getError('projects/docs-revision-not-found'),
    }
  return { data: serializeRevision(discarded), error: null }
}

/** Abandoned-work handling: discard every open draft owned by the Run. */
export async function discardDraftsForRun(
  organizationId: string,
  projectRef: string,
  runId: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const discarded = await revisions.discardDraftsForRun(
    tenant.id,
    project.id,
    runId
  )
  return { data: { discarded }, error: null }
}

/** Reviewer view data: the Run draft plus its diff against the base. */
export async function getReviewDraft(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  runId: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const resolved = await repository.resolvePageRef(
    tenant.id,
    project.id,
    pageRef
  )
  if (!resolved)
    return { data: null, error: getError('projects/docs-page-not-found') }
  const draft = await revisions.getDraftForRun(
    tenant.id,
    project.id,
    resolved.page.id,
    runId
  )
  if (!draft)
    return {
      data: null,
      error: getError('projects/docs-revision-not-found'),
    }
  const baseId =
    draft.revision.baseRevision ?? resolved.page.publishedRevisionId
  const base =
    baseId === null
      ? null
      : await revisions.getRevisionWithSections(tenant.id, project.id, baseId)
  return {
    data: {
      object: 'projects.docs-review-draft' as const,
      revision: serializeRevision(draft.revision),
      baseRevision: base ? serializeRevision(base.revision) : null,
      diff: diffRevisionSections(
        (base?.sections ?? []).map((section) => ({
          key: section.key,
          title: section.title,
          bodyMarkdown: section.bodyMarkdown,
        })),
        draft.sections
          .filter((section) => !section.removed)
          .map((section) => ({
            key: section.key,
            title: section.title,
            bodyMarkdown: section.bodyMarkdown,
          }))
      ),
    },
    error: null,
  }
}
