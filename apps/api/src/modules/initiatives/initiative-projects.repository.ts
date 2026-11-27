import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { InitiativeProjectRow } from './initiatives.serializers.js'
import { isUniqueViolation, type Tx } from './initiatives.repository.js'

const projectSelect = {
  id: true,
  name: true,
  key: true,
  slug: true,
  status: true,
  health: true,
  priority: true,
  targetDate: true,
  archivedAt: true,
} as const

function linksWhere(
  tenantId: string,
  initiativeId: string,
  readableProjectIds?: readonly string[]
) {
  return {
    tenantId,
    initiativeId,
    ...(readableProjectIds
      ? { projectId: { in: [...readableProjectIds] } }
      : {}),
  }
}

/** Counts an Initiative's Project links, within `readableProjectIds` when set. */
export function countLinks(
  tenantId: string,
  initiativeId: string,
  readableProjectIds?: readonly string[]
): Promise<number> {
  return prisma.initiativeProject.count({
    where: linksWhere(tenantId, initiativeId, readableProjectIds),
  })
}

export function listLinks(
  tenantId: string,
  initiativeId: string,
  page: { limit: number; startingAfter?: string },
  /** When set, only links to these Projects (the caller's readable Projects). */
  readableProjectIds?: readonly string[]
): Promise<InitiativeProjectRow[]> {
  return prisma.initiativeProject.findMany({
    where: linksWhere(tenantId, initiativeId, readableProjectIds),
    include: { project: { select: projectSelect } },
    cursor: page.startingAfter ? { id: page.startingAfter } : undefined,
    skip: page.startingAfter ? 1 : 0,
    take: page.limit + 1,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
}

export function findLink(
  tenantId: string,
  initiativeId: string,
  projectId: string
) {
  return prisma.initiativeProject.findFirst({
    where: { tenantId, initiativeId, projectId },
    include: { project: { select: projectSelect } },
  })
}

export async function nextPosition(
  tx: Tx,
  tenantId: string,
  initiativeId: string
): Promise<number> {
  const max = await tx.initiativeProject.aggregate({
    where: { tenantId, initiativeId },
    _max: { position: true },
  })
  return (max._max.position ?? -1) + 1
}

/** Returns `null` when the pair already exists (unique violation). */
export async function insertLink(
  tx: Tx,
  data: Prisma.InitiativeProjectUncheckedCreateInput
): Promise<{ id: string } | null> {
  try {
    // A savepoint keeps the outer transaction usable after the violation.
    await tx.$executeRaw`SAVEPOINT attach_link`
    const row = await tx.initiativeProject.create({ data })
    await tx.$executeRaw`RELEASE SAVEPOINT attach_link`
    return row
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT attach_link`
    return null
  }
}

export function deleteLink(
  tx: Tx,
  tenantId: string,
  initiativeId: string,
  projectId: string
) {
  return tx.initiativeProject.deleteMany({
    where: { tenantId, initiativeId, projectId },
  })
}

export function listLinkIds(tx: Tx, tenantId: string, initiativeId: string) {
  return tx.initiativeProject.findMany({
    where: { tenantId, initiativeId },
    select: { id: true, projectId: true },
    take: 5000,
  })
}

export async function setPositions(
  tx: Tx,
  updates: { id: string; position: number }[]
) {
  for (const update of updates)
    await tx.initiativeProject.update({
      where: { id: update.id },
      data: { position: update.position },
    })
}

/** Initiatives (non-archived) of one Project, for the Project overview. */
export function initiativesOfProject(
  tenantId: string,
  projectId: string,
  limit: number
) {
  return prisma.initiativeProject.findMany({
    where: { tenantId, projectId, initiative: { is: { archivedAt: null } } },
    include: { initiative: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
}

export function countInitiativesOfProject(tenantId: string, projectId: string) {
  return prisma.initiativeProject.count({
    where: { tenantId, projectId, initiative: { is: { archivedAt: null } } },
  })
}
