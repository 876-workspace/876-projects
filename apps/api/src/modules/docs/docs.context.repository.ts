import { prisma } from '../../db/index.js'

export function countUnboundPages(tenantId: string, projectId: string) {
  return prisma.docsPage.count({
    where: {
      tenantId,
      projectId,
      entityId: null,
      lifecycle: { not: 'archived' },
      archivedAt: null,
    },
  })
}

export function listCoveredPages(
  tenantId: string,
  projectId: string,
  entityIds: string[]
) {
  if (entityIds.length === 0) return Promise.resolve([])
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      entityId: null,
      lifecycle: { not: 'archived' },
      archivedAt: null,
      links: {
        some: {
          tenantId,
          projectId,
          targetType: 'software-entity',
          relation: 'covers',
          targetId: { in: entityIds },
        },
      },
    },
    select: { id: true, key: true, title: true },
    orderBy: { key: 'asc' },
    take: 50,
  })
}

/**
 * Reads the documentation pages associated with software entities.
 */
export async function listPagesByEntityIds(
  tenantId: string,
  projectId: string,
  entityIds: string[]
) {
  if (entityIds.length === 0) return []
  return prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      entityId: { in: entityIds },
      lifecycle: { not: 'archived' },
      archivedAt: null,
    },
    include: { sections: { orderBy: { order: 'asc' } } },
    orderBy: [{ navigationOrder: 'asc' }, { key: 'asc' }],
  })
}
