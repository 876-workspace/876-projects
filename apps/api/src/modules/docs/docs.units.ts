import type { z } from 'zod'
import {
  compactDocsTemplate,
  DOCS_DISCOVERED_UNIT_KINDS,
  docsSetForPage,
  type DocsSetKey,
  docsCheckUnitsResultSchema,
  docsGapsResponseSchema,
  docsUnitKey,
  DOCS_MESSAGES,
  resolveDocsRequirements,
  validateNoImpact,
  type DocsCheckUnitsInput,
  type DocsWriteUnitsInput,
  type DocsUnitKind,
  type DocsProjectProfile,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { resolveForProject } from '../preferences/index.js'
import * as repository from './docs.units.repository.js'
import { resolveDocsPolicy } from './docs.policy.js'
import * as requirementsRepository from './docs.requirements.repository.js'
import { evaluateRequirements } from './docs.requirements.js'
import { prisma } from '../../db/index.js'
import { resolveChangeRepository } from '../delivery/delivery.attribution.js'
import {
  listForTarget,
  listPathsWithCodeReferences,
} from '../delivery/delivery.decision-references.js'
import { findEntityById, findEntityByKey } from '../software/index.js'
import { missingChangesetNotices } from '../releases/index.js'
import { computeDocsGaps } from './docs.gaps.js'
import { entityCheck } from './docs.requirements.entities.js'
import { provisionPublicationTx } from './docs.publications.repository.js'
import { docsSetByKey } from './docs.catalog.js'

export function suggestedKind(path: string): DocsUnitKind {
  if (/(?:^|[/.])routes?(?:[/.]|$)/.test(path)) return 'endpoint'
  if (/(?:^|\/)components\//.test(path)) return 'component'
  if (/(?:^|\/)(?:bin|cli)(?:\/|\.)/.test(path)) return 'cli-command'
  if (/(?:^|\/)errors\.ts$/.test(path)) return 'error'
  if (/(?:^|\/)\.env\.example$/.test(path)) return 'config'
  if (/(?:^|\/)prisma\/schema(?:\/|\.)/.test(path)) return 'data-model'
  if (/(?:^|\/)api\//.test(path)) return 'endpoint'
  return 'module'
}
export function missingUnit(path: string, profile: DocsProjectProfile | null) {
  const kind = suggestedKind(path)
  const container =
    profile?.containers
      .filter((c) => c.path === '.' || path.startsWith(c.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0]?.path ?? '.'
  const name = (
    container === '.' ? path : path.slice(container.length + 1)
  ).replace(/\.[^.\/]+$/, '')
  return { path, suggestedUnitKey: docsUnitKey(kind, container, name), kind }
}
async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}
export async function gaps(
  organizationId: string,
  projectRef: string,
  query: { entity?: string; limit?: number; startingAfter?: string }
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenantId, projectId } = resolved.data
  const entity = query.entity
    ? ((await findEntityById(tenantId, projectId, query.entity)) ??
      (await findEntityByKey(tenantId, projectId, query.entity)))
    : null
  if (query.entity && !entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const { depth } = await resolveDocsPolicy(tenantId, projectId)
  const result = await computeDocsGaps({
    tenantId,
    projectId,
    ...(entity ? { entityId: entity.id } : {}),
    depth,
    limit: query.limit ?? 50,
    ...(query.startingAfter ? { startingAfter: query.startingAfter } : {}),
  })
  const templates: Partial<Record<DocsUnitKind, string>> = {}
  for (const kind of new Set(result.gaps.map((gap) => gap.kind)))
    templates[kind] = compactDocsTemplate(kind, depth)
  return {
    data: docsGapsResponseSchema.parse({ ...result, templates }),
    error: null,
  }
}

export async function checkUnits(
  organizationId: string,
  projectRef: string,
  input: DocsCheckUnitsInput
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenantId, projectId } = resolved.data
  const state = await repository.checkState(tenantId, projectId, input)
  const covered: z.input<typeof docsCheckUnitsResultSchema>['covered'] = []
  for (const path of input.paths) {
    const units = state.pages.flatMap((page) => {
      const matches = repository
        .anchors(page.sourceAnchors)
        .filter((a) => a.path === path.path)
      return matches.length
        ? [
            {
              unitKey: page.unitKey!,
              kind: page.unitKind as DocsUnitKind,
              title: page.title,
              pageId: page.id,
              publishedRevisionId: page.publishedRevisionId,
              pendingRevisionId: page.pendingRevisionId,
              status: (page.unitStatus ?? 'draft') as 'draft',
              stale: matches.some(
                (a) =>
                  path.status === 'deleted' ||
                  Boolean(a.hash && path.hash && a.hash !== path.hash)
              ),
            },
          ]
        : []
    })
    if (units.length) covered.push({ path: path.path, units })
  }
  const pathStrings = input.paths.map((p) => p.path)
  const owners = await requirementsRepository.ownersForPaths(
    tenantId,
    projectId,
    pathStrings
  )
  const featureIssue = input.runId
    ? ((await requirementsRepository.runIsFeature(tenantId, input.runId)) ??
      false)
    : false
  const [preferences, policy] = await Promise.all([
    resolveForProject(organizationId, projectId, ['docs.stoppedKinds']),
    resolveDocsPolicy(tenantId, projectId),
  ])
  const { depth, gate } = policy
  // Without the setting no kind counts as stopped, so a page too many is asked
  // for and never one too few.
  const rawStoppedKinds = preferences.data?.find(
    (preference) => preference.key === 'docs.stoppedKinds'
  )?.value
  const stoppedKinds = new Set<string>(
    Array.isArray(rawStoppedKinds)
      ? rawStoppedKinds.filter(
          (item): item is string => typeof item === 'string'
        )
      : []
  )
  const documentedContainers = state.profile
    ? state.profile.containers
        .filter((c) =>
          state.pages.some(
            (page) =>
              page.unitKind === 'overview' &&
              page.unitStatus !== 'stub' &&
              page.unitKey?.startsWith(`overview:${c.path}/`)
          )
        )
        .map((c) => c.path)
    : undefined
  const requirements = resolveDocsRequirements({
    paths: pathStrings,
    depth,
    profile: state.profile,
    owners: Object.fromEntries(owners.map((o) => [o.path, o.entityKey])),
    documentedContainers,
    // Each page's owning entity, so a requirement updates the entity's
    // existing page instead of owing a new one (D11).
    pages: state.pages.map((page) => ({
      ...page,
      entityKey:
        owners.find((owner) => owner.entityId === page.entityId)?.entityKey ??
        null,
    })),
    featureIssue,
  }).filter((req) => !stoppedKinds.has(req.kind))
  // D05: contract kinds come from discovered entities; path rules stay for
  // what discovery does not cover (business rules, permissions, runbooks).
  const entities = await entityCheck({
    tenantId,
    projectId,
    paths: pathStrings,
    depth,
    gate,
    pages: state.pages,
  })
  const ruleRequirements = requirements.filter(
    (req) =>
      !(
        DOCS_DISCOVERED_UNIT_KINDS.has(req.kind) &&
        req.paths.every((path) => entities.boundPaths.has(path))
      )
  )
  const hashes = new Map(input.paths.map((p) => [p.path, p.hash]))
  const pages = state.pages.map((page) => ({
    unitKey: page.unitKey,
    unitKind: page.unitKind,
    unitStatus: page.unitStatus,
    anchors: repository.anchors(page.sourceAnchors),
    fields:
      'fields' in page && page.fields && typeof page.fields === 'object'
        ? (page.fields as Record<string, unknown>)
        : {},
  }))
  const evaluated = evaluateRequirements(
    ruleRequirements,
    pages.map((p) => ({
      unitKey: p.unitKey,
      unitKind: p.unitKind,
      unitStatus: p.unitStatus,
      anchoredPaths: new Set(p.anchors.map((a) => a.path)),
      fields: p.fields,
    })),
    (page, path) => {
      const source = pages.find((p) => p.unitKey === page.unitKey)
      const anchor = source?.anchors.find((a) => a.path === path)
      const hash = hashes.get(path)
      return !(anchor?.hash && hash && anchor.hash !== hash)
    },
    input.runId
      ? await requirementsRepository.resolutionsForRun(tenantId, input.runId)
      : undefined,
    depth
  )
  for (const path of input.paths.filter((item) => item.status === 'deleted')) {
    for (const page of pages.filter((item) =>
      item.anchors.some((anchor) => anchor.path === path.path)
    )) {
      if (!page.unitKey || !page.unitKind) continue
      evaluated.push({
        id: `source-removed:${page.unitKey}:${path.path}`,
        rule: 'source-removed',
        tier: 'behaviour',
        kind: page.unitKind as DocsUnitKind,
        label: 'Source removed',
        requires: 'Rewrite or archive the page whose source was removed.',
        paths: [path.path],
        suggestedUnitKey: page.unitKey,
        entityKey: null,
        container: '.',
        status: 'open',
        reason: 'source-removed',
      })
    }
  }
  const rejected: { path: string; message: string }[] = []
  const toPersist = []
  for (const item of input.noImpact ?? []) {
    for (const req of evaluated) {
      if (req.status === 'satisfied' || !req.paths.includes(item.path)) continue
      if (req.reason === 'source-removed') continue
      const failure = validateNoImpact(req.tier, item.reason)
      if (failure) {
        const message = DOCS_MESSAGES[failure]
        if (
          !rejected.some((r) => r.path === item.path && r.message === message)
        )
          rejected.push({ path: item.path, message })
        continue
      }
      req.status = 'no-impact'
      req.reason = item.reason.trim()
      toPersist.push({
        requirementId: req.id,
        rule: req.rule,
        tier: req.tier,
        path: item.path,
        reason: req.reason,
      })
    }
  }
  if (input.runId && toPersist.length)
    await requirementsRepository.saveResolutions(
      tenantId,
      projectId,
      input.runId,
      toPersist
    )
  const missing = evaluated
    .filter((r) => r.status === 'open')
    .flatMap((r) =>
      r.paths
        .filter((p) => !covered.some((c) => c.path === p))
        .map((path) => ({
          path,
          suggestedUnitKey: r.suggestedUnitKey,
          kind: r.kind,
        }))
    )
  const templates: Partial<Record<DocsUnitKind, string>> = {}
  for (const r of evaluated)
    if (r.status === 'open')
      templates[r.kind] = compactDocsTemplate(r.kind, depth)
  for (const m of missing)
    templates[m.kind] = compactDocsTemplate(m.kind, depth)

  let decisions: z.infer<typeof docsCheckUnitsResultSchema>['decisions'] = []
  let staleFromDecisions: z.infer<
    typeof docsCheckUnitsResultSchema
  >['staleFromDecisions'] = []
  let resolvedRepositoryId: string | undefined = input.repositoryId
  try {
    const repo = await resolveChangeRepository(tenantId, projectId, {
      repositoryId: input.repositoryId,
    })
    if (repo) {
      resolvedRepositoryId = repo.id
      for (const path of await listPathsWithCodeReferences(
        organizationId,
        repo.id,
        pathStrings
      )) {
        if (decisions.length >= 20) break
        const targetRes = await listForTarget(organizationId, {
          targetType: 'code-path',
          targetId: `${repo.id}:${path}`,
        })
        if (targetRes.data && targetRes.data.length > 0) {
          const uniqueDecisions: Array<{
            id: string
            displayId: string | null
            planKey: string | null
            title: string
            status: string
          }> = []
          for (const item of targetRes.data) {
            const d = item.decision
            if (d && (d.status === 'accepted' || d.status === 'proposed')) {
              if (!uniqueDecisions.some((existing) => existing.id === d.id)) {
                uniqueDecisions.push({
                  id: d.id,
                  displayId: d.displayId ?? null,
                  planKey: d.planKey ?? null,
                  title: d.title,
                  status: d.status,
                })
              }
            }
          }
          if (uniqueDecisions.length > 0) {
            decisions.push({
              path,
              decisions: uniqueDecisions,
            })
          }
        }
      }
    }

    const pagesWithStaleSections = await prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        sections: {
          some: {
            possiblyStale: true,
          },
        },
      },
      select: {
        id: true,
        title: true,
        publishedRevisionId: true,
        revisions: {
          where: {
            publishedAt: { not: null },
          },
          orderBy: { publishedAt: 'desc' },
          take: 1,
          select: {
            id: true,
            publishedAt: true,
          },
        },
        sections: {
          where: {
            possiblyStale: true,
          },
          select: {
            updatedAt: true,
          },
        },
      },
      take: 100,
    })

    for (const page of pagesWithStaleSections) {
      if (staleFromDecisions.length >= 50) break
      let publishedAtSec: number | null = null
      if (page.revisions[0]?.publishedAt) {
        publishedAtSec = Number(page.revisions[0].publishedAt)
      } else if (page.publishedRevisionId) {
        const rev = await prisma.docsRevision.findUnique({
          where: { id: page.publishedRevisionId },
          select: { publishedAt: true },
        })
        if (rev?.publishedAt) {
          publishedAtSec = Number(rev.publishedAt)
        }
      }

      const maxSectionUpdatedAtSec =
        page.sections.length > 0
          ? Math.max(...page.sections.map((s) => Number(s.updatedAt)))
          : -1

      const docDecisionsResult = await listForTarget(organizationId, {
        targetType: 'doc',
        targetId: page.id,
      })

      if (docDecisionsResult.data && docDecisionsResult.data.length > 0) {
        const matchingDecisions: Array<{
          id: string
          displayId: string | null
          planKey: string | null
          title: string
          status: string
        }> = []

        for (const item of docDecisionsResult.data) {
          const d = item.decision
          if (!d) continue
          const isSupersededOrRejected =
            d.status === 'superseded' || d.status === 'rejected'
          let isUpdatedLater = false
          if (publishedAtSec !== null) {
            isUpdatedLater = d.updatedAt > publishedAtSec
          } else if (maxSectionUpdatedAtSec >= 0) {
            isUpdatedLater = d.updatedAt > maxSectionUpdatedAtSec
          }
          if (isSupersededOrRejected || isUpdatedLater) {
            if (!matchingDecisions.some((existing) => existing.id === d.id)) {
              matchingDecisions.push({
                id: d.id,
                displayId: d.displayId ?? null,
                planKey: d.planKey ?? null,
                title: d.title,
                status: d.status,
              })
            }
          }
        }

        if (matchingDecisions.length > 0) {
          staleFromDecisions.push({
            pageId: page.id,
            title: page.title,
            decisionIds: matchingDecisions.map((d) => d.id),
            labels: matchingDecisions.map((d) => {
              const idPart = d.displayId ?? d.id
              const prefix = d.planKey ? `${d.planKey}/${idPart}` : idPart
              return `${prefix} ${d.title} [${d.status}]`
            }),
          })
        }
      }
    }
  } catch {
    decisions = []
    staleFromDecisions = []
  }

  const { notices: releaseNotices } = await missingChangesetNotices({
    organizationId,
    tenantId,
    projectId,
    repositoryId: resolvedRepositoryId,
    executionId: input.executionId,
    changedPaths: pathStrings,
  })

  return {
    data: docsCheckUnitsResultSchema.parse({
      depth,
      gate,
      policy,
      profile: state.profile,
      repoWrites: state.repoWrites,
      covered,
      missing,
      templates,
      owners,
      requirements: evaluated.map(({ container: _c, ...r }) => r),
      rejected,
      affectedEntities: entities.affectedEntities,
      requiredChanges: entities.requiredChanges,
      unrelatedGaps: entities.unrelatedGaps,
      completionBlocked: entities.completionBlocked,
      decisions,
      staleFromDecisions,
      releaseNotices,
    }),
    error: null,
  }
}
/** Review and depth for docs.write come from the documentation policy (D08). */
async function policyWriteOptions(tenantId: string, projectId: string) {
  const policy = await resolveDocsPolicy(tenantId, projectId)
  return {
    requireReview: policy.publishing.requireReview,
    depth: policy.depth,
  }
}

/** Reference publications a batch of unit kinds writes into (D02). */
export function referencePublicationKinds(
  kinds: readonly DocsUnitKind[]
): DocsSetKey[] {
  const out = new Set<DocsSetKey>()
  for (const kind of kinds) {
    const set = docsSetForPage({ unitKind: kind, generator: null })
    if (set && docsSetByKey(set).reference) out.add(set)
  }
  return [...out]
}

async function ensureReferencePublications(
  tenantId: string,
  projectId: string,
  kinds: readonly DocsUnitKind[]
) {
  for (const kind of referencePublicationKinds(kinds))
    await provisionPublicationTx(prisma, {
      tenantId,
      projectId,
      kind,
      subjectEntityId: null,
    })
}

export async function writeUnits(
  organizationId: string,
  projectRef: string,
  input: DocsWriteUnitsInput,
  options: { draftOnly?: boolean } = {}
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  if (Buffer.byteLength(JSON.stringify(input)) > 1024 * 1024)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Units exceed the batch budget.',
      }),
    }
  try {
    // D09: a required change names its publication; the first page of a
    // reference kind provisions that publication if it is absent.
    await ensureReferencePublications(
      resolved.data.tenantId,
      resolved.data.projectId,
      input.units.map((unit) => unit.kind)
    )
    return {
      data: await repository.writeBatch(
        organizationId,
        resolved.data.tenantId,
        resolved.data.projectId,
        input,
        {
          draftOnly: options.draftOnly === true,
          ...(await policyWriteOptions(
            resolved.data.tenantId,
            resolved.data.projectId
          )),
        }
      ),
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          error instanceof Error ? error.message : 'Unit batch rolled back.',
      }),
    }
  }
}
