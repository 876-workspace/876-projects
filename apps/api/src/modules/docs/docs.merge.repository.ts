import { prisma } from '../../db/index.js'
import { anchoredPathSet } from './docs.requirements.js'

/**
 * M18 post-merge reconciliation reads/writes. Draft verification compares
 * draft snapshots against live section versions; fingerprint verification
 * moves stored binding fingerprints to merge-observed values.
 */
export async function listDraftsForRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.docsRevision.findMany({
    where: { tenantId, projectId, runId, state: 'draft', awaitingApproval: false },
    include: {
      sections: true,
      page: { include: { sections: true } },
    },
    orderBy: { createdAt: 'asc' },
  })
}

export async function updateBindingFingerprint(
  bindingId: string,
  input: {
    contractFingerprint: string | null
    fingerprintType: string | null
    fingerprintSource: string | null
  }
) {
  return prisma.softwareBinding.update({
    where: { id: bindingId },
    data: {
      contractFingerprint: input.contractFingerprint,
      fingerprintType: input.fingerprintType,
      fingerprintSource: input.fingerprintSource,
    },
  })
}

export async function listRunEntityIds(tenantId: string, runId: string) {
  const links = await prisma.softwareEntityLink.findMany({
    where: { tenantId, subjectType: 'run', subjectId: runId },
    select: { entityId: true },
  })
  return [...new Set(links.map((link) => link.entityId))]
}

export async function reconcileUnitPages(
  tenantId: string, projectId: string, entityIds: string[], changedPaths: string[],
  removedPaths: string[], mergeRevision: string, observedAt: number
) {
  const changed = new Set(changedPaths)
  const removed = new Set(removedPaths)
  const pages = await prisma.docsPage.findMany({
    where: { tenantId, projectId, unitKey: { not: null }, lifecycle: { not: 'archived' } },
    include: { revisions: { where: { state: 'draft', awaitingApproval: true }, select: { id: true } } },
  })
  for (const page of pages) {
    const anchors = anchoredPathSet(page.sourceAnchors)
    if (!anchors.size || page.revisions.length || !page.publishedRevisionId || page.unitStatus === 'stub') continue
    if (!entityIds.includes(page.entityId ?? '') && ![...anchors].some((path) => changed.has(path))) continue
    const stale = [...anchors].some((path) => removed.has(path))
    await prisma.$transaction(async (tx) => {
      const updated = await tx.docsPage.updateMany({
        where: { id: page.id, tenantId, projectId, publishedRevisionId: page.publishedRevisionId, revisions: { none: { state: 'draft', awaitingApproval: true } } },
        data: { unitStatus: stale ? 'stale' : 'verified' },
      })
      if (!stale && updated.count) {
        const revision = await tx.docsRevision.findUniqueOrThrow({ where: { id: page.publishedRevisionId! } })
        const evidence = revision.publicationEvidence
        const base =
          evidence && typeof evidence === 'object' && !Array.isArray(evidence)
            ? evidence
            : {}
        await tx.docsRevision.update({ where: { id: revision.id }, data: { publicationEvidence: { ...base, providerMergeRevision: mergeRevision, observedAt } } })
      }
    })
  }
}

/** Marks a page's live sections possibly stale, so coverage reads it as outdated (D05). */
export function markPageSectionsStale(tenantId: string, pageId: string) {
  return prisma.docsSection.updateMany({
    where: { tenantId, pageId },
    data: { possiblyStale: true },
  })
}
