import { prisma } from '../../db/index.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import { publishRevision } from './docs.revisions.repository.js'
import { advanceUnitEntityDocDepth } from './docs.unit-doc-depth.js'

export function pendingApproval(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.docsRevision.findFirst({
    where: {
      tenantId,
      projectId,
      pageId,
      state: 'draft',
      awaitingApproval: true,
    },
    select: { id: true, createdAt: true },
  })
}

export function approvePending(
  tenantId: string,
  projectId: string,
  pageId: string,
  actor: { membershipId: string; userId: string },
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    await lockDocsHierarchy(tx, tenantId, projectId)
    const pending = await tx.docsRevision.findFirst({
      where: {
        tenantId,
        projectId,
        pageId,
        state: 'draft',
        awaitingApproval: true,
      },
    })
    if (!pending) return 'not-pending' as const
    const published = await publishRevision(
      tenantId,
      projectId,
      pageId,
      pending.id,
      {
        mergeRevision: null,
        publishedBy: actor,
        now,
      },
      tx
    )
    if (!published) return 'conflict' as const
    const page = await tx.docsPage.findFirst({
      where: { id: pageId, tenantId, projectId },
      select: {
        id: true,
        entityId: true,
        publishedRevisionId: true,
        unitStatus: true,
      },
    })
    if (page) {
      await advanceUnitEntityDocDepth(tx, { tenantId, projectId, page })
    }
    return 'approved' as const
  })
}
