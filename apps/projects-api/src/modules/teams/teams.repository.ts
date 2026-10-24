import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'

export { prisma }
export type TeamTransaction = Prisma.TransactionClient

/** All membership and owner mutations serialize on the team row. */
export async function withLockedTeam<T>(
  tenantId: string,
  teamId: string,
  fn: (tx: TeamTransaction) => Promise<T>
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${tenantId} AND id = ${teamId} FOR UPDATE`
    return fn(tx)
  })
}
export async function listForPrincipal(
  tenantId: string,
  membershipId: string,
  options: {
    limit: number
    startingAfter?: string
    includeRetired: boolean
    regularMember: boolean
  }
) {
  // Authorization in WHERE precedes ordering/limit. Private teams stay undiscoverable.
  const where: Prisma.TeamWhereInput = {
    tenantId,
    ...(options.includeRetired ? {} : { status: 'active' }),
    ...(options.startingAfter ? { id: { gt: options.startingAfter } } : {}),
    parentTeamId: null,
    OR: [
      ...(options.regularMember
        ? [{ accessMode: { in: ['open', 'closed'] } }]
        : []),
      {
        memberships: {
          some: { membershipId, status: 'active', sources: { some: {} } },
        },
      },
    ],
    ...(!options.regularMember ? { allowGuests: true } : {}),
  }
  return prisma.team.findMany({
    where,
    take: options.limit + 1,
    orderBy: { id: 'asc' },
  })
}
