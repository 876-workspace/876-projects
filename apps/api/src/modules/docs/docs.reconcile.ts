import type {
  DocsDepth,
  DocsGate,
  DocsHealth,
  RunDocumentationEvidence,
} from '@876/projects/contracts'
import {
  DOCS_DEPTHS,
  DOCS_GATES,
  docsProjectProfileSchema,
  missingDocsFields,
  resolveDocsRequirements,
  stricterDocsGate,
  type DocsUnitKind,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { resolveDocsPolicy } from './docs.policy.js'
import { softwareModuleEnabled } from '../software/index.js'
import * as tenants from '../tenants/index.js'
import {
  anchoredPathSet,
  docsDebtOf,
  evaluateRequirements,
} from './docs.requirements.js'
import * as requirementsRepository from './docs.requirements.repository.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import { computeDocsGaps, deriveEntityDocDepth } from './docs.gaps.js'
import { loadStoppedPageKinds } from './docs.page-reads.js'
import {
  runDocsException,
  runUnresolvedRequiredChanges,
} from './docs.duties.js'

function parseDocsDepth(value: unknown): DocsDepth | null {
  return typeof value === 'string' &&
    (DOCS_DEPTHS as readonly string[]).includes(value)
    ? (value as DocsDepth)
    : null
}

function parseDocsGate(value: unknown): DocsGate | null {
  return typeof value === 'string' &&
    (DOCS_GATES as readonly string[]).includes(value)
    ? (value as DocsGate)
    : null
}

export function extractSnapshotDocsDepth(raw: unknown): DocsDepth | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      return extractSnapshotDocsDepth(JSON.parse(raw))
    } catch {
      return null
    }
  }
  if (typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const direct =
    parseDocsDepth(record['docs.depth']) ?? parseDocsDepth(record.docsDepth)
  if (direct) return direct
  if (Array.isArray(record.preferences)) {
    for (const item of record.preferences) {
      if (
        item &&
        typeof item === 'object' &&
        (item as { key?: unknown }).key === 'docs.depth'
      ) {
        const parsed = parseDocsDepth((item as { value?: unknown }).value)
        if (parsed) return parsed
      }
    }
  } else if (record.preferences && typeof record.preferences === 'object') {
    const prefs = record.preferences as Record<string, unknown>
    const parsed =
      parseDocsDepth(prefs['docs.depth']) ?? parseDocsDepth(prefs.docsDepth)
    if (parsed) return parsed
  }
  for (const nestedKey of [
    'snapshot',
    'preferenceSnapshot',
    'trackingPolicySnapshot',
    'briefSnapshot',
  ]) {
    if (nestedKey in record) {
      const nested = extractSnapshotDocsDepth(record[nestedKey])
      if (nested) return nested
    }
  }
  if (Array.isArray(record.briefs)) {
    for (const brief of record.briefs) {
      const nested = extractSnapshotDocsDepth(brief)
      if (nested) return nested
    }
  }
  if (Array.isArray(record.executions)) {
    for (const execution of record.executions) {
      const nested = extractSnapshotDocsDepth(execution)
      if (nested) return nested
    }
  }
  return null
}

export function extractSnapshotDocsGate(raw: unknown): DocsGate | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      return extractSnapshotDocsGate(JSON.parse(raw))
    } catch {
      return null
    }
  }
  if (typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const direct =
    parseDocsGate(record['docs.gate']) ?? parseDocsGate(record.docsGate)
  if (direct) return direct
  if (Array.isArray(record.preferences)) {
    for (const item of record.preferences) {
      if (
        item &&
        typeof item === 'object' &&
        (item as { key?: unknown }).key === 'docs.gate'
      ) {
        const parsed = parseDocsGate((item as { value?: unknown }).value)
        if (parsed) return parsed
      }
    }
  } else if (record.preferences && typeof record.preferences === 'object') {
    const prefs = record.preferences as Record<string, unknown>
    const parsed =
      parseDocsGate(prefs['docs.gate']) ?? parseDocsGate(prefs.docsGate)
    if (parsed) return parsed
  }
  for (const nestedKey of [
    'snapshot',
    'preferenceSnapshot',
    'trackingPolicySnapshot',
    'briefSnapshot',
  ]) {
    if (nestedKey in record) {
      const nested = extractSnapshotDocsGate(record[nestedKey])
      if (nested) return nested
    }
  }
  if (Array.isArray(record.briefs)) {
    for (const brief of record.briefs) {
      const nested = extractSnapshotDocsGate(brief)
      if (nested) return nested
    }
  }
  if (Array.isArray(record.executions)) {
    for (const execution of record.executions) {
      const nested = extractSnapshotDocsGate(execution)
      if (nested) return nested
    }
  }
  return null
}

async function resolveRunDocsDepth(
  tenantId: string,
  projectId: string,
  runId: string
): Promise<DocsDepth> {
  try {
    const run = await prisma.run?.findFirst?.({
      where: { tenantId, id: runId },
      select: {
        trackingPolicySnapshot: true,
        briefs: {
          select: { snapshot: true },
          orderBy: { createdAt: 'asc' },
          take: 5,
        },
        executions: {
          select: { briefSnapshot: true },
          orderBy: { createdAt: 'asc' },
          take: 5,
        },
      },
    })
    const fromRun = extractSnapshotDocsDepth(run)
    if (fromRun) return fromRun
  } catch {
    // Fall through to brief lookup or effective preference
  }
  try {
    const brief = await prisma.brief?.findFirst?.({
      where: { tenantId, runId },
      select: { snapshot: true },
      orderBy: { createdAt: 'asc' },
    })
    const fromBrief = extractSnapshotDocsDepth(brief)
    if (fromBrief) return fromBrief
  } catch {
    // Fall through to the documentation policy
  }
  return (await resolveDocsPolicy(tenantId, projectId)).depth
}

/**
 * The Run's documentation gate: the documentation policy's gate (D08), or a
 * stricter one pinned by the Run's tracking snapshot or its Brief snapshots.
 * A snapshot never weakens the policy, and an unset policy resolves to the
 * organization default, never silently to `off`.
 */
export async function resolveRunDocsGate(
  tenantId: string,
  projectId: string,
  runId: string
): Promise<DocsGate> {
  let pinned: DocsGate | null = null
  try {
    const run = await prisma.run?.findFirst?.({
      where: { tenantId, id: runId },
      select: {
        trackingPolicySnapshot: true,
        briefs: {
          select: { snapshot: true },
          orderBy: { createdAt: 'asc' },
          take: 5,
        },
        executions: {
          select: { briefSnapshot: true },
          orderBy: { createdAt: 'asc' },
          take: 5,
        },
      },
    })
    pinned = extractSnapshotDocsGate(run)
  } catch {
    pinned = null
  }
  const policy = await resolveDocsPolicy(tenantId, projectId)
  return stricterDocsGate(pinned, policy.gate) ?? policy.gate
}

export async function evaluateRunDocs(
  tenantId: string,
  projectId: string,
  runId: string,
  options: { publishedOnly?: boolean } = {}
) {
  const [changes, pages, config] = await Promise.all([
    prisma.repositoryChange.findMany({
      where: { tenantId, runId, invalidatedAt: null },
      include: { changedPaths: true },
    }),
    prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        unitKey: { not: null },
        lifecycle: { not: 'archived' },
        archivedAt: null,
      },
      select: {
        id: true,
        entityId: true,
        unitKey: true,
        unitStatus: true,
        sourceAnchors: true,
        publishedRevisionId: true,
        unitKind: true,
        updatedAt: true,
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
      },
    }),
    prisma.docsProjectConfig.findFirst({
      where: { tenantId, projectId },
      select: { profile: true },
    }),
  ])
  const paths = new Set(
    changes.flatMap((change) => {
      const value = change.changedPaths
      return Array.isArray(value)
        ? value.flatMap((item) =>
            typeof item === 'object' &&
            item !== null &&
            'path' in item &&
            typeof item.path === 'string'
              ? [item.path]
              : []
          )
        : []
    })
  )
  const covered = new Set<string>()
  const stale: string[] = []
  const evidence: RunDocumentationEvidence[] = []
  const entityState = new Map<
    string,
    'open' | 'blocked' | 'resolved' | 'no-impact'
  >()
  for (const page of pages) {
    const anchors = Array.isArray(page.sourceAnchors) ? page.sourceAnchors : []
    const relevant = anchors.some(
      (anchor) =>
        typeof anchor === 'object' &&
        anchor !== null &&
        'path' in anchor &&
        typeof anchor.path === 'string' &&
        paths.has(anchor.path)
    )
    if (!relevant) continue
    for (const anchor of anchors)
      if (
        typeof anchor === 'object' &&
        anchor !== null &&
        'path' in anchor &&
        typeof anchor.path === 'string'
      )
        covered.add(anchor.path)
    const latestChange = changes.reduce(
      (latest, change) =>
        change.changedPaths.some((path) =>
          anchors.some(
            (anchor) =>
              typeof anchor === 'object' &&
              anchor !== null &&
              'path' in anchor &&
              anchor.path === path.path
          )
        )
          ? Math.max(latest, Number(change.observedAt))
          : latest,
      0
    )
    const unresolved =
      Number(page.updatedAt) < latestChange ||
      page.unitStatus === 'stale' ||
      page.unitStatus === 'stub' ||
      (options.publishedOnly && !page.publishedRevisionId)
    if (unresolved) stale.push(page.unitKey!)
    if (page.entityId)
      entityState.set(page.entityId, unresolved ? 'open' : 'resolved')
    if (page.publishedRevisionId)
      evidence.push({
        pageId: page.id,
        docsRevisionId: page.publishedRevisionId,
        ...(page.entityId ? { entityId: page.entityId } : {}),
      })
  }
  const missing = [...paths].filter((path) => !covered.has(path))
  // Requirements for the Run's changed paths. Fresh = the page was updated
  // after the latest recorded change touching the path.
  const changedAt = new Map<string, number>()
  for (const change of changes)
    for (const item of Array.isArray(change.changedPaths)
      ? change.changedPaths
      : [])
      changedAt.set(
        item.path,
        Math.max(changedAt.get(item.path) ?? 0, Number(change.observedAt))
      )
  const parsedProfile = config?.profile
    ? docsProjectProfileSchema.safeParse(config.profile)
    : null
  const profile = parsedProfile?.success ? parsedProfile.data : null
  const changedList = [...paths]
  const [owners, resolutions, featureIssue, depth, stoppedKinds] =
    await Promise.all([
      requirementsRepository.ownersForPaths(tenantId, projectId, changedList),
      requirementsRepository.resolutionsForRun(tenantId, runId),
      requirementsRepository.runIsFeature(tenantId, runId),
      resolveRunDocsDepth(tenantId, projectId, runId),
      (async () => {
        try {
          const organizationId = await tenants.resolveOrganizationId(tenantId)
          const kinds = await loadStoppedPageKinds(
            organizationId ?? tenantId,
            projectId
          )
          return new Set<string>(kinds)
        } catch {
          return new Set<string>()
        }
      })(),
    ])
  const requirements = evaluateRequirements(
    resolveDocsRequirements({
      paths: changedList,
      depth,
      profile,
      owners: Object.fromEntries(owners.map((o) => [o.path, o.entityKey])),
      documentedContainers: profile
        ? profile.containers
            .filter((c) =>
              pages.some(
                (p) =>
                  p.unitKind === 'overview' &&
                  p.unitStatus !== 'stub' &&
                  p.unitKey?.startsWith(`overview:${c.path}/`)
              )
            )
            .map((c) => c.path)
        : undefined,
      pages,
      featureIssue: featureIssue === true,
    }).filter((req) => !stoppedKinds.has(req.kind)),
    pages.map((page) => ({
      unitKey: page.unitKey,
      unitKind: page.unitKind,
      unitStatus: page.unitStatus,
      anchoredPaths: anchoredPathSet(page.sourceAnchors),
      fields:
        'fields' in page && page.fields && typeof page.fields === 'object'
          ? (page.fields as Record<string, unknown>)
          : parseFieldsMarkdown(
              (page as { sections?: { bodyMarkdown: string | null }[] })
                .sections?.[0]?.bodyMarkdown ?? null
            ),
    })),
    (page, path) => {
      const source = pages.find((p) => p.unitKey === page.unitKey)
      return (
        !!source &&
        Number(source.updatedAt) >= (changedAt.get(path) ?? 0) &&
        (!options.publishedOnly || !!source.publishedRevisionId)
      )
    },
    resolutions,
    depth
  )
  const observed = changes.map((c) => Number(c.observedAt))
  const debt = docsDebtOf(
    requirements,
    observed.length ? Math.min(...observed) : null
  )
  const touchedEntityRefs = new Set<string>(entityState.keys())
  for (const owner of owners) {
    touchedEntityRefs.add(owner.entityId ?? owner.entityKey)
  }
  for (const entityRef of touchedEntityRefs) {
    const gapsResult = await computeDocsGaps({
      tenantId,
      projectId,
      entityId: entityRef,
      depth,
      limit: 50,
    })
    const isUnbound = gapsResult.unbound.some(
      (item) => item.entityId === entityRef || item.entityKey === entityRef
    )
    if (
      isUnbound ||
      (gapsResult.gaps.length === 0 &&
        Object.values(gapsResult.totals).every((count) => count === 0))
    ) {
      continue
    }
    const resolvedEntityId =
      gapsResult.gaps[0]?.entityId ??
      pages.find((page) => page.entityId === entityRef)?.entityId ??
      owners.find(
        (owner) => owner.entityId === entityRef || owner.entityKey === entityRef
      )?.entityId ??
      entityRef
    const entityGaps = gapsResult.gaps.filter(
      (gap) => gap.entityId === resolvedEntityId || gap.entityKey === entityRef
    )
    const hasOverviewContent =
      pages.some(
        (page) =>
          page.entityId === resolvedEntityId &&
          page.unitKind === 'overview' &&
          page.unitStatus !== 'stub' &&
          page.unitStatus !== 'stale'
      ) ||
      (gapsResult.totals.ok > 0 &&
        !entityGaps.some((gap) => gap.kind === 'overview'))
    const derivedDepth = deriveEntityDocDepth(entityGaps, hasOverviewContent)
    await requirementsRepository.updateEntityDocDepth?.(
      tenantId,
      projectId,
      resolvedEntityId,
      derivedDepth
    )
  }
  const health: DocsHealth =
    debt.contract.length || debt.behaviour.length ? 'needs-attention' : 'clean'
  return {
    health,
    evidence,
    entityState,
    units: { covered: covered.size, missing, stale },
    requirements,
    debt,
  }
}
export type RunDocsEvaluation = Awaited<ReturnType<typeof evaluateRunDocs>>

/**
 * Open Docs debt for a Run, in the shape completion gating reads. Contract
 * and behaviour ids drive the docs.gate blockers; counts drive the agent-facing reason.
 */
export async function docsDebtForRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  const [{ debt, requirements }, gate, depth] = await Promise.all([
    evaluateRunDocs(tenantId, projectId, runId),
    // With the Documentation module off nothing blocks; gaps are still counted.
    softwareModuleEnabled(tenantId).then((enabled) =>
      enabled
        ? resolveRunDocsGate(tenantId, projectId, runId)
        : ('off' as const)
    ),
    resolveRunDocsDepth(tenantId, projectId, runId),
  ])
  const required = requirements.filter((item) => item.tier !== 'informational')
  const open = required.filter((item) => item.status === 'open')
  const incomplete = open.filter((item) => item.state === 'incomplete')
  // D10: under a gate, the Run's required entity changes without a draft
  // hold completion like contract debt, unless an exception is recorded.
  const [requiredChangesUnresolved, exception] = await Promise.all([
    gate === 'off'
      ? Promise.resolve([] as string[])
      : runUnresolvedRequiredChanges({
          tenantId,
          projectId,
          runId,
          depth,
          gate,
        }),
    runDocsException(tenantId, runId),
  ])
  const contractIds = exception
    ? []
    : [...new Set([...debt.contract, ...requiredChangesUnresolved])]
  return {
    required: {
      total: required.length,
      missing: open.length - incomplete.length,
      incomplete: incomplete.length,
      incompleteUnitKeys: incomplete.map((item) => item.suggestedUnitKey),
      depth,
    },
    blocked: contractIds.length + (exception ? 0 : debt.behaviour.length),
    oldestBlockedAt: debt.oldestObservedAt,
    contract: contractIds.length,
    behaviour: exception ? 0 : debt.behaviour.length,
    tier1Unresolved: contractIds,
    behaviourUnresolved: exception ? [] : debt.behaviourUnresolved,
    requiredChangesUnresolved,
    exception,
    gate,
  }
}

export type ExecutionDocsPublished = {
  pages: { unitKey: string; kind: string; missingFields: string[] }[]
  noImpact: { path: string; reason: string }[]
}

/**
 * What one Execution published with the docs.write workflow and the no-impact reasons it
 * recorded. Read by the implementation report's appended Documentation
 * section. A page's missing fields are measured on its current content.
 */
export async function docsPublishedByExecution(
  tenantId: string,
  projectId: string,
  runId: string,
  executionId: string
): Promise<ExecutionDocsPublished> {
  const [revisions, resolutions, depth] = await Promise.all([
    prisma.docsRevision.findMany({
      where: { tenantId, projectId, executionId, state: { not: 'discarded' } },
      select: { pageId: true },
    }),
    prisma.docsRequirementResolution.findMany({
      where: { tenantId, projectId, executionId },
      select: { path: true, reason: true },
      orderBy: { createdAt: 'asc' },
    }),
    resolveRunDocsDepth(tenantId, projectId, runId),
  ])
  const pages = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      id: { in: [...new Set(revisions.map((revision) => revision.pageId))] },
      unitKey: { not: null },
      archivedAt: null,
    },
    select: {
      unitKey: true,
      unitKind: true,
      sections: { where: { key: 'fields' }, select: { bodyMarkdown: true } },
    },
    orderBy: { unitKey: 'asc' },
  })
  return {
    pages: pages.map((page) => ({
      unitKey: page.unitKey!,
      kind: page.unitKind ?? 'unknown',
      missingFields: missingDocsFields(
        (page.unitKind ?? 'module') as DocsUnitKind,
        parseFieldsMarkdown(page.sections[0]?.bodyMarkdown ?? null),
        depth
      ),
    })),
    noImpact: resolutions,
  }
}
