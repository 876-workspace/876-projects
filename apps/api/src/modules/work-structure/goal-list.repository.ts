import { prisma } from '../../db/index.js'

export async function listOrganizationGoals(
  tenantId: string,
  status?: 'open' | 'completed' | 'canceled',
  ownership?: { teamId?: string; ownerUserId?: string }
) {
  return prisma.goal.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(ownership?.teamId ? { teamId: ownership.teamId } : {}),
      ...(ownership?.ownerUserId ? { ownerUserId: ownership.ownerUserId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}
