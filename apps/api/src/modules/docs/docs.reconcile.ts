import type {
  DocsHealth,
  RunDocumentationEvidence,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'

export async function evaluateRunDocs(
  tenantId: string,
  projectId: string,
  runId: string,
  options: { publishedOnly?: boolean } = {}
) {
  const [changes, pages] = await Promise.all([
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
        updatedAt: true,
      },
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
  const health: DocsHealth =
    stale.length || missing.length ? 'needs-attention' : 'clean'
  return {
    health,
    evidence,
    entityState,
    units: { covered: covered.size, missing, stale },
  }
}
export type RunDocsEvaluation = Awaited<ReturnType<typeof evaluateRunDocs>>
