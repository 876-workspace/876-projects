import { prisma } from '../../db/index.js'

export type GoalCollectionQuery = {
  status?: 'open' | 'completed' | 'canceled'
  teamId?: string
  ownerUserId?: string
  projectId?: string
  readableProjectIds?: readonly string[]
  limit?: number
  after?: string
}

export async function listOrganizationGoals(
  tenantId: string,
  query: GoalCollectionQuery
) {
  const where = {
    tenantId,
    deletedAt: null,
    ...(query.teamId ? { teamId: query.teamId } : {}),
    ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.readableProjectIds !== undefined
      ? { AND: [{ projectId: { in: [...query.readableProjectIds] } }] }
      : {}),
  }
  const anchor = query.after
    ? await prisma.goal.findFirst({
        where: { ...where, id: query.after },
        select: { id: true, createdAt: true, position: true, key: true },
      })
    : null
  if (query.after && !anchor) return []

  return prisma.goal.findMany({
    where: {
      ...where,
      ...(anchor
        ? { OR: query.projectId ? [
            { position: { gt: anchor.position } },
            { position: anchor.position, key: { gt: anchor.key } },
            { position: anchor.position, key: anchor.key, id: { gt: anchor.id } },
          ] : [
            { createdAt: { lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { lt: anchor.id } },
          ] }
        : {}),
    },
    orderBy: query.projectId
      ? [{ position: 'asc' }, { key: 'asc' }, { id: 'asc' }]
      : [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(query.limit !== undefined ? { take: query.limit + 1 } : {}),
  })
}
