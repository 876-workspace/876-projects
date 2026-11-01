import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/** Active documentation units of a Project: the pages Project progress counts. */
const activeUnits = (tenantId: string, projectIds: string[]) =>
  ({
    tenantId,
    projectId: { in: projectIds },
    lifecycle: 'active',
    unitKind: { not: null },
  }) satisfies Prisma.DocsPageWhereInput

export const countActiveUnitsByStatus = (
  tenantId: string,
  projectIds: string[]
) =>
  prisma.docsPage.groupBy({
    by: ['projectId', 'unitStatus'],
    where: activeUnits(tenantId, projectIds),
    _count: { _all: true },
  })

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
