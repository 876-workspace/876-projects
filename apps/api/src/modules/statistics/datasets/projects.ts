import type { Prisma } from '../../../db/generated/prisma/client.js'
import { prisma } from '../../../db/index.js'
import type { CalcInput } from '../statistics.types.js'

/** The scope and access conditions shared by Project metrics and reports. */
export function projectScopeWhere(
  input: Pick<CalcInput, 'tenantId' | 'scope' | 'access'>
): Prisma.ProjectWhereInput[] {
  const conditions: Prisma.ProjectWhereInput[] = []
  if (input.scope.type === 'project') conditions.push({ id: input.scope.id })
  // The Team that owns a Project is its lead Team.
  if (input.scope.type === 'team')
    conditions.push({
      teams: {
        some: {
          tenantId: input.tenantId,
          teamId: input.scope.id,
          role: 'lead',
        },
      },
    })
  if (input.access)
    conditions.push({ id: { in: [...input.access.projectIds] } })

  return conditions
}

/** The live Projects of a report scope. */
export function listScopedProjects(
  input: Pick<CalcInput, 'tenantId' | 'scope' | 'access'>
) {
  return prisma.project.findMany({
    where: {
      tenantId: input.tenantId,
      archivedAt: null,
      AND: projectScopeWhere(input),
    },
    select: {
      id: true,
      name: true,
      key: true,
      status: true,
      health: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
}
