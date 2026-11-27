import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { MAX_BULK_PAGE_IDS } from './docs.schemas.js'

export { MAX_BULK_PAGE_IDS }

export type BulkPagesResult = {
  updated: string[]
  missing: string[]
}

function normalizePageIds(pageIds: readonly string[]): string[] {
  if (pageIds.length > MAX_BULK_PAGE_IDS) {
    throw new RangeError(
      `At most ${MAX_BULK_PAGE_IDS} pageIds may be processed at once.`
    )
  }
  return [...new Set(pageIds)]
}

function partitionIdempotentPageIds(
  requestedIds: readonly string[],
  existingRows: readonly { id: string; archivedAt: bigint | null }[],
  shouldUpdate: (row: { id: string; archivedAt: bigint | null }) => boolean
): BulkPagesResult {
  const byId = new Map(existingRows.map((row) => [row.id, row]))
  const updated: string[] = []
  const missing: string[] = []
  for (const id of requestedIds) {
    const row = byId.get(id)
    if (!row) {
      missing.push(id)
    } else if (shouldUpdate(row)) {
      updated.push(id)
    }
    // Pages that already exist in the target state are skipped silently:
    // omitted from both `updated` and `missing`.
  }
  return { updated, missing }
}

function partitionPageIds(
  requestedIds: readonly string[],
  existingRows: readonly { id: string }[]
): BulkPagesResult {
  const found = new Set(existingRows.map((row) => row.id))
  return {
    updated: requestedIds.filter((id) => found.has(id)),
    missing: requestedIds.filter((id) => !found.has(id)),
  }
}

export async function archivePages(
  tenantId: string,
  projectId: string,
  pageIds: readonly string[],
  actorId: string
): Promise<BulkPagesResult> {
  const uniqueIds = normalizePageIds(pageIds)
  if (uniqueIds.length === 0) return { updated: [], missing: [] }
  return prisma.$transaction(async (tx) => {
    const existing = await tx.docsPage.findMany({
      where: { tenantId, projectId, id: { in: uniqueIds } },
      select: { id: true, archivedAt: true },
    })
    const result = partitionIdempotentPageIds(
      uniqueIds,
      existing,
      (row) => row.archivedAt === null
    )
    if (result.updated.length > 0) {
      await tx.docsPage.updateMany({
        where: {
          tenantId,
          projectId,
          id: { in: result.updated },
          archivedAt: null,
        },
        data: {
          archivedAt: BigInt(nowUnixSeconds()),
          archivedBy: actorId,
          updatedAt: BigInt(nowUnixSeconds()),
        },
      })
    }
    return result
  })
}

export async function restorePages(
  tenantId: string,
  projectId: string,
  pageIds: readonly string[]
): Promise<BulkPagesResult> {
  const uniqueIds = normalizePageIds(pageIds)
  if (uniqueIds.length === 0) return { updated: [], missing: [] }
  return prisma.$transaction(async (tx) => {
    const existing = await tx.docsPage.findMany({
      where: { tenantId, projectId, id: { in: uniqueIds } },
      select: { id: true, archivedAt: true },
    })
    const result = partitionIdempotentPageIds(
      uniqueIds,
      existing,
      (row) => row.archivedAt !== null
    )
    if (result.updated.length > 0) {
      await tx.docsPage.updateMany({
        where: {
          tenantId,
          projectId,
          id: { in: result.updated },
          archivedAt: { not: null },
        },
        data: {
          archivedAt: null,
          archivedBy: null,
          updatedAt: BigInt(nowUnixSeconds()),
        },
      })
    }
    return result
  })
}

/**
 * Permanently deletes up to 100 docs pages and their revisions in one
 * transaction. Pages do not need to be archived first (D06). Deleting a parent
 * page re-parents its child pages to the root (`parentPageId = null`) via the
 * `onDelete: SetNull` constraint on `DocsPage.parent` (`DocsPageTree`).
 * Revisions are explicitly deleted inside the same transaction before pages
 * (in addition to DB `onDelete: Cascade`).
 */
export async function deletePages(
  tenantId: string,
  projectId: string,
  pageIds: readonly string[]
): Promise<BulkPagesResult> {
  const uniqueIds = normalizePageIds(pageIds)
  if (uniqueIds.length === 0) return { updated: [], missing: [] }
  return prisma.$transaction(async (tx) => {
    const existing = await tx.docsPage.findMany({
      where: { tenantId, projectId, id: { in: uniqueIds } },
      select: { id: true },
    })
    const result = partitionPageIds(uniqueIds, existing)
    if (result.updated.length > 0) {
      await tx.docsRevision.deleteMany({
        where: { tenantId, projectId, pageId: { in: result.updated } },
      })
      await tx.docsPage.deleteMany({
        where: { tenantId, projectId, id: { in: result.updated } },
      })
    }
    return result
  })
}
