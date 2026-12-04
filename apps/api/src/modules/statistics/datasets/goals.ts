import type { Prisma } from '../../../db/generated/prisma/client.js'
import { prisma } from '../../../db/index.js'
import type { CalcInput } from '../statistics.types.js'

/** The Goals behind the Goal metric and the Goal progress report. */
export function goalWhere(
  input: Pick<CalcInput, 'tenantId' | 'scope' | 'access'>
): Prisma.GoalWhereInput {
  return {
    tenantId: input.tenantId,
    deletedAt: null,
    ...(input.scope.type === 'project'
      ? { projectId: input.scope.id }
      : input.access
        ? { projectId: { in: [...input.access.projectIds] } }
        : {}),
  }
}

export function listGoals(
  input: Pick<CalcInput, 'tenantId' | 'scope' | 'access'>
) {
  return prisma.goal.findMany({
    where: goalWhere(input),
    select: {
      id: true,
      key: true,
      name: true,
      status: true,
      ownerUserId: true,
      targetDate: true,
      projectId: true,
      project: { select: { name: true } },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
}
