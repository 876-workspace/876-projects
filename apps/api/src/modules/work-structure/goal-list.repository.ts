import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  inIdOrder,
  pageOfIds,
  type IdPageRequest,
} from '../../platform/views/id-page.js'

export type GoalCollectionQuery = {
  status?: 'open' | 'completed' | 'canceled'
  q?: string
  teamId?: string
  ownerUserId?: string
  projectId?: string
  readableProjectIds?: readonly string[]
  limit?: number
  after?: string
}

/** One page of a view's Goals, in the view's own order. */
export async function pageOfViewGoals(
  where: Prisma.GoalWhereInput,
  orderBy: Prisma.GoalOrderByWithRelationInput[],
  page: IdPageRequest
) {
  const ids = (
    await prisma.goal.findMany({ where, orderBy, select: { id: true } })
  ).map((row) => row.id)
  const slice = pageOfIds(ids, page)
  const rows = await prisma.goal.findMany({
    where: { AND: [where, { id: { in: slice.ids } }] },
  })
  return {
    rows: inIdOrder(rows, slice.ids),
    hasMore: slice.hasMore,
    totalCount: ids.length,
  }
}

export async function listOrganizationGoals(
  tenantId: string,
  query: GoalCollectionQuery
) {
  const matches = query.q
    ? {
        OR: [
          { name: { contains: query.q, mode: 'insensitive' as const } },
          { key: { contains: query.q, mode: 'insensitive' as const } },
          { summary: { contains: query.q, mode: 'insensitive' as const } },
        ],
      }
    : undefined
  const scope =
    query.readableProjectIds !== undefined
      ? [{ projectId: { in: [...query.readableProjectIds] } }]
      : []
  const baseWhere = {
    tenantId,
    deletedAt: null,
    ...(query.teamId ? { teamId: query.teamId } : {}),
    ...(query.ownerUserId ? { ownerUserId: query.ownerUserId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
  }
  const anchor = query.after
    ? await prisma.goal.findFirst({
        where: {
          ...baseWhere,
          ...(scope.length || matches
            ? { AND: [...scope, ...(matches ? [matches] : [])] }
            : {}),
          id: query.after,
        },
        select: { id: true, createdAt: true, position: true, key: true },
      })
    : null
  if (query.after && !anchor) return []

  const pageConditions: Prisma.GoalWhereInput[] = [
    ...scope,
    ...(matches ? [matches] : []),
  ]
  if (anchor) {
    pageConditions.push({
      OR: query.projectId
        ? [
            { position: { gt: anchor.position } },
            { position: anchor.position, key: { gt: anchor.key } },
            {
              position: anchor.position,
              key: anchor.key,
              id: { gt: anchor.id },
            },
          ]
        : [
            { createdAt: { lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { lt: anchor.id } },
          ],
    })
  }
  return prisma.goal.findMany({
    where: {
      ...baseWhere,
      ...(pageConditions.length ? { AND: pageConditions } : {}),
    },
    orderBy: query.projectId
      ? [{ position: 'asc' }, { key: 'asc' }, { id: 'asc' }]
      : [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(query.limit !== undefined ? { take: query.limit + 1 } : {}),
  })
}
