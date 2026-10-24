import { prisma } from '../../db/index.js'

export async function listOrganizationGoals(
  tenantId: string,
  status?: 'open' | 'completed' | 'canceled'
) {
  return prisma.goal.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(status ? { status } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}
