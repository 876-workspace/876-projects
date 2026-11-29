import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

const PLANNING_PREVIEW_LIMIT = 100

export async function listGoalPlanning(
  tenantId: string,
  goalId: string
) {
  const [sections, exitCriteria, dependencies] = await Promise.all([
    prisma.goalSection.findMany({
      where: { tenantId, goalId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      take: PLANNING_PREVIEW_LIMIT + 1,
    }),
    prisma.goalAcceptanceCriterion.findMany({
      where: { tenantId, goalId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      take: PLANNING_PREVIEW_LIMIT + 1,
    }),
    prisma.goalDependency.findMany({
      where: {
        tenantId,
        predecessor: { is: { deletedAt: null } },
        successor: { is: { deletedAt: null } },
        OR: [
          { predecessorGoalId: goalId },
          { successorGoalId: goalId },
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

export function createGoalSection(
  data: Parameters<typeof prisma.goalSection.create>[0]['data']
) {
  return prisma.goalSection.create({ data })
}

export function retrieveGoalSection(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalSection.findFirst({
    where: { tenantId, goalId, id },
  })
}

export function retrieveGoalSectionByKey(
  tenantId: string,
  goalId: string,
  key: string
) {
  return prisma.goalSection.findFirst({
    where: { tenantId, goalId, key },
  })
}

export function updateGoalSection(
  id: string,
  data: Parameters<typeof prisma.goalSection.update>[0]['data']
) {
  return prisma.goalSection.update({ where: { id }, data })
}

export function deleteGoalSection(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalSection.deleteMany({
    where: { tenantId, goalId, id },
  })
}

export function createGoalCriterion(
  data: Parameters<typeof prisma.goalAcceptanceCriterion.create>[0]['data']
) {
  return prisma.goalAcceptanceCriterion.create({ data })
}

export function retrieveGoalCriterion(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalAcceptanceCriterion.findFirst({
    where: { tenantId, goalId, id },
  })
}

export function updateGoalCriterion(
  id: string,
  data: Parameters<typeof prisma.goalAcceptanceCriterion.update>[0]['data']
) {
  return prisma.goalAcceptanceCriterion.update({ where: { id }, data })
}

export function deleteGoalCriterion(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalAcceptanceCriterion.deleteMany({
    where: { tenantId, goalId, id },
  })
}

export function retrieveGoalDependency(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalDependency.findFirst({
    where: {
      tenantId,
      id,
      OR: [
        { predecessorGoalId: goalId },
        { successorGoalId: goalId },
      ],
    },
  })
}

export function createGoalDependency(
  data: Parameters<typeof prisma.goalDependency.create>[0]['data']
) {
  return prisma.goalDependency.create({ data })
}

export function deleteGoalDependency(
  tenantId: string,
  goalId: string,
  id: string
) {
  return prisma.goalDependency.deleteMany({
    where: {
      tenantId,
      id,
      OR: [
        { predecessorGoalId: goalId },
        { successorGoalId: goalId },
      ],
    },
  })
}

export async function hasGoalDependencyPath(
  tenantId: string,
  startId: string,
  targetId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma
): Promise<boolean> {
  const rows = await client.$queryRaw<{ found: boolean }[]>(Prisma.sql`
    WITH RECURSIVE reachable(id) AS (
      SELECT successor_goal_id
      FROM projects_goal_dependencies
      WHERE tenant_id = ${tenantId} AND predecessor_goal_id = ${startId}
      UNION
      SELECT dependency.successor_goal_id
      FROM projects_goal_dependencies dependency
      JOIN reachable ON reachable.id = dependency.predecessor_goal_id
      WHERE dependency.tenant_id = ${tenantId}
    )
    SELECT EXISTS(SELECT 1 FROM reachable WHERE id = ${targetId}) AS found
  `)
  return rows[0]?.found ?? false
}

export async function createGoalDependencyIfAcyclic(data: {
  id: string
  tenantId: string
  predecessorGoalId: string
  successorGoalId: string
  createdAt: bigint
}) {
  return prisma.$transaction(async (transaction) => {
    // Serialize dependency graph writes within a tenant so concurrent requests
    // cannot both pass cycle detection and create a cycle.
    await transaction.$queryRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtext(${data.tenantId}))
    `)
    const createsCycle = await hasGoalDependencyPath(
      data.tenantId,
      data.successorGoalId,
      data.predecessorGoalId,
      transaction
    )
    if (createsCycle) return { row: null, createsCycle: true }
    const row = await transaction.goalDependency.create({ data })
    return { row, createsCycle: false }
  })
}
