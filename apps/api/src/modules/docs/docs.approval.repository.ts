import { prisma } from '../../db/index.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import { publishRevision } from './docs.revisions.repository.js'
import * as software from '../software/index.js'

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
    const page = await tx.docsPage.findUniqueOrThrow({ where: { id: pageId } })
    if (page.entityId)
      await software.setEntityDocDepth(
        tenantId,
        projectId,
        page.entityId,
        'documented',
        page.id,
        tx
      )
    return 'approved' as const
  })
}
