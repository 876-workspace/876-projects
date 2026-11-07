import type {
  DocsHealth,
  RunDocumentationEvidence,
} from '@876/projects/contracts'
import { resolveDocsRequirements } from '@876/projects/contracts'
import { docsProjectProfileSchema } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import {
  anchoredPathSet,
  docsDebtOf,
  evaluateRequirements,
} from './docs.requirements.js'
import * as requirementsRepository from './docs.requirements.repository.js'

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
  const [owners, resolutions, featureIssue] = await Promise.all([
    requirementsRepository.ownersForPaths(tenantId, projectId, changedList),
    requirementsRepository.resolutionsForRun(tenantId, runId),
    requirementsRepository.runIsFeature(tenantId, runId),
  ])
  const requirements = evaluateRequirements(
    resolveDocsRequirements({
      paths: changedList,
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
      featureIssue: featureIssue === true,
    }),
    pages.map((page) => ({
      unitKey: page.unitKey,
      unitKind: page.unitKind,
      unitStatus: page.unitStatus,
      anchoredPaths: anchoredPathSet(page.sourceAnchors),
    })),
    (page, path) => {
      const source = pages.find((p) => p.unitKey === page.unitKey)
      return (
        !!source &&
        Number(source.updatedAt) >= (changedAt.get(path) ?? 0) &&
        (!options.publishedOnly || !!source.publishedRevisionId)
      )
    },
    resolutions
  )
  const observed = changes.map((c) => Number(c.observedAt))
  const debt = docsDebtOf(
    requirements,
    observed.length ? Math.min(...observed) : null
  )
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
 * ids drive the Tier 1 gate; counts drive the agent-facing reason.
 */
export async function docsDebtForRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  const { debt } = await evaluateRunDocs(tenantId, projectId, runId)
  return {
    blocked: debt.contract.length + debt.behaviour.length,
    oldestBlockedAt: debt.oldestObservedAt,
    contract: debt.contract.length,
    behaviour: debt.behaviour.length,
    tier1Unresolved: debt.contract,
  }
}
