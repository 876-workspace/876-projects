import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

const PLANNING_PREVIEW_LIMIT = 100

export async function listMilestonePlanning(
  tenantId: string,
  milestoneId: string
) {
  const [sections, exitCriteria, dependencies] = await Promise.all([
    prisma.milestoneSection.findMany({
      where: { tenantId, milestoneId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      take: PLANNING_PREVIEW_LIMIT + 1,
    }),
    prisma.milestoneAcceptanceCriterion.findMany({
      where: { tenantId, milestoneId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      take: PLANNING_PREVIEW_LIMIT + 1,
    }),
    prisma.milestoneDependency.findMany({
      where: {
        tenantId,
        OR: [
          { predecessorMilestoneId: milestoneId },
          { successorMilestoneId: milestoneId },
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: PLANNING_PREVIEW_LIMIT + 1,
    }),
  ])
  return {
    sections: sections.slice(0, PLANNING_PREVIEW_LIMIT),
    exitCriteria: exitCriteria.slice(0, PLANNING_PREVIEW_LIMIT),
    dependencies: dependencies.slice(0, PLANNING_PREVIEW_LIMIT),
    hasMore: {
      sections: sections.length > PLANNING_PREVIEW_LIMIT,
      exitCriteria: exitCriteria.length > PLANNING_PREVIEW_LIMIT,
      dependencies: dependencies.length > PLANNING_PREVIEW_LIMIT,
    },
  }
}

export function createMilestoneSection(
  data: Parameters<typeof prisma.milestoneSection.create>[0]['data']
) {
  return prisma.milestoneSection.create({ data })
}

export function retrieveMilestoneSection(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneSection.findFirst({
    where: { tenantId, milestoneId, id },
  })
}

export function retrieveMilestoneSectionByKey(
  tenantId: string,
  milestoneId: string,
  key: string
) {
  return prisma.milestoneSection.findFirst({
    where: { tenantId, milestoneId, key },
  })
}

export function updateMilestoneSection(
  id: string,
  data: Parameters<typeof prisma.milestoneSection.update>[0]['data']
) {
  return prisma.milestoneSection.update({ where: { id }, data })
}

export function deleteMilestoneSection(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneSection.deleteMany({
    where: { tenantId, milestoneId, id },
  })
}

export function createMilestoneCriterion(
  data: Parameters<typeof prisma.milestoneAcceptanceCriterion.create>[0]['data']
) {
  return prisma.milestoneAcceptanceCriterion.create({ data })
}

export function retrieveMilestoneCriterion(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneAcceptanceCriterion.findFirst({
    where: { tenantId, milestoneId, id },
  })
}

export function updateMilestoneCriterion(
  id: string,
  data: Parameters<typeof prisma.milestoneAcceptanceCriterion.update>[0]['data']
) {
  return prisma.milestoneAcceptanceCriterion.update({ where: { id }, data })
}

export function deleteMilestoneCriterion(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneAcceptanceCriterion.deleteMany({
    where: { tenantId, milestoneId, id },
  })
}

export function retrieveMilestoneDependency(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneDependency.findFirst({
    where: {
      tenantId,
      id,
      OR: [
        { predecessorMilestoneId: milestoneId },
        { successorMilestoneId: milestoneId },
      ],
    },
  })
}

export function createMilestoneDependency(
  data: Parameters<typeof prisma.milestoneDependency.create>[0]['data']
) {
  return prisma.milestoneDependency.create({ data })
}

export function deleteMilestoneDependency(
  tenantId: string,
  milestoneId: string,
  id: string
) {
  return prisma.milestoneDependency.deleteMany({
    where: {
      tenantId,
      id,
      OR: [
        { predecessorMilestoneId: milestoneId },
        { successorMilestoneId: milestoneId },
      ],
    },
  })
}

export async function hasMilestoneDependencyPath(
  tenantId: string,
  startId: string,
  targetId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<boolean> {
  const rows = await client.$queryRaw<{ found: boolean }[]>(Prisma.sql`
    WITH RECURSIVE reachable(id) AS (
      SELECT successor_milestone_id
      FROM projects_milestone_dependencies
      WHERE tenant_id = ${tenantId} AND predecessor_milestone_id = ${startId}
      UNION
      SELECT dependency.successor_milestone_id
      FROM projects_milestone_dependencies dependency
      JOIN reachable ON reachable.id = dependency.predecessor_milestone_id
      WHERE dependency.tenant_id = ${tenantId}
    )
    SELECT EXISTS(SELECT 1 FROM reachable WHERE id = ${targetId}) AS found
  `)
  return rows[0]?.found ?? false
}

export async function createMilestoneDependencyIfAcyclic(data: {
  id: string
  tenantId: string
  predecessorMilestoneId: string
  successorMilestoneId: string
  createdAt: bigint
}) {
  return prisma.$transaction(async (transaction) => {
    // Serialize dependency graph writes within a tenant so concurrent requests
    // cannot both pass cycle detection and create a cycle.
    await transaction.$queryRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}))
    `)
    const createsCycle = await hasMilestoneDependencyPath(
      data.tenantId,
      data.successorMilestoneId,
      data.predecessorMilestoneId,
      transaction
    )
    if (createsCycle) return { row: null, createsCycle: true }
    const row = await transaction.milestoneDependency.create({ data })
    return { row, createsCycle: false }
  })
}
