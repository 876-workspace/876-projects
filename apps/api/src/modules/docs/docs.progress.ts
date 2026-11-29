import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { countUnitReadiness } from './docs.readiness.repository.js'
export { unitReadinessFilter } from './docs.readiness.repository.js'

/** Active documentation units of a Project: the pages Project progress counts. */
const activeUnits = (tenantId: string, projectIds: string[]) =>
  ({
    tenantId,
    projectId: { in: projectIds },
    lifecycle: 'active',
    archivedAt: null,
    unitKind: { not: null },
  }) satisfies Prisma.DocsPageWhereInput

export const countActiveUnitsByStatus = (
  tenantId: string,
  projectIds: string[]
) => countUnitReadiness(tenantId, projectIds)

export const listActiveUnits = async (
  tenantId: string,
  projectId: string,
  unitFilter: Prisma.DocsPageWhereInput[],
  take: number
) => {
  const where = { ...activeUnits(tenantId, [projectId]), OR: unitFilter }
  const [rows, total] = await Promise.all([
    prisma.docsPage.findMany({
      where,
      select: { id: true, title: true, unitStatus: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take,
    }),
    prisma.docsPage.count({ where }),
  ])
  return { rows, total }
}
