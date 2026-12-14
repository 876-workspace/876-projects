import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

const identity = { id: true, key: true, name: true } as const

export function source(
  tenantId: string,
  goalId: string,
  db: Prisma.TransactionClient = prisma
) {
  return db.goal.findFirst({
    where: { tenantId, id: goalId, deletedAt: null },
    select: {
      ...identity,
      projectId: true,
      summary: true,
      startDate: true,
      targetDate: true,
      updatedAt: true,
      project: {
        select: {
          ...identity,
          tenantId: true,
          visibility: true,
          archivedAt: true,
          revision: true,
          teams: {
            where: { role: 'lead' },
            select: {
              team: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                  accessMode: true,
                },
              },
            },
            take: 1,
          },
          initiativeLinks: {
            select: {
              initiative: {
                select: {
                  id: true,
                  name: true,
                  archivedAt: true,
                  leadTeamId: true,
                },
              },
            },
            orderBy: { initiativeId: 'asc' },
            take: 30,
          },
        },
      },
    },
  })
}

const issueSelect = {
  id: true,
  title: true,
  identifier: true,
  revision: true,
  status: true,
  projectId: true,
  goalId: true,
  teamId: true,
  parentIssueId: true,
  taskListId: true,
  releaseId: true,
  introducedInReleaseId: true,
  cycleId: true,
  clientVisible: true,
  archivedAt: true,
  deletedAt: true,
  _count: {
    select: {
      children: { where: { deletedAt: null } },
      sourceRelations: true,
      targetRelations: true,
    },
  },
} as const

export function candidates(
  tenantId: string,
  goalId: string,
  teamIds?: string[]
) {
  return prisma.issue.findMany({
    where: {
      tenantId,
      goalId,
      deletedAt: null,
      ...(teamIds
        ? { OR: [{ teamId: null }, { teamId: { in: teamIds } }] }
        : {}),
    },
    select: issueSelect,
    orderBy: { id: 'asc' },
    take: 51,
  })
}

export function findIssue(
  tenantId: string,
  issueId: string,
  db: Prisma.TransactionClient = prisma
) {
  return db.issue.findFirst({
    where: { tenantId, id: issueId },
    select: issueSelect,
  })
}

export function readProject(
  tenantId: string,
  projectId: string,
  db: Prisma.TransactionClient = prisma
) {
  return db.project.findFirst({
    where: { tenantId, id: projectId, archivedAt: null },
    select: {
      ...identity,
      tenantId: true,
      visibility: true,
      teams: {
        where: { role: 'lead' },
        take: 1,
        select: { teamId: true },
      },
    },
  })
}

export function lookupPromotion(tenantId: string, goalId: string) {
  return prisma.milestonePromotion.findUnique({
    where: { tenantId_goalId: { tenantId, goalId } },
    include: { moves: { orderBy: { issueId: 'asc' } } },
  })
}

export function lookupPromotionForProject(tenantId: string, projectId: string) {
  return prisma.milestonePromotion.findFirst({
    where: { tenantId, projectId },
    select: { goalId: true },
  })
}

export async function lockPromotionSource(
  tx: Prisma.TransactionClient,
  tenantId: string,
  goalId: string,
  projectId: string
) {
  await tx.$queryRaw`SELECT id FROM projects_goals WHERE tenant_id = ${tenantId} AND id = ${goalId} FOR SHARE`
  await tx.$queryRaw`SELECT id FROM projects_projects WHERE tenant_id = ${tenantId} AND id = ${projectId} FOR SHARE`
}

export async function recordPromotion(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    goalId: string
    sourceProjectId: string
    projectId: string
    createdByUserId: string
    createdAt: bigint
    initiativeIds: string[]
    selected: Array<{ id: string; identifier: string; revision: number }>
  }
) {
  const { initiativeIds, selected, ...promotion } = input
  await tx.milestonePromotion.create({
    data: {
      ...promotion,
      moves: {
        create: selected.map((item) => ({
          issueId: item.id,
          originalIdentifier: item.identifier,
          reviewedRevision: item.revision,
        })),
      },
    },
  })
  if (initiativeIds.length)
    await tx.initiativeProject.createMany({
      data: initiativeIds.map((initiativeId) => ({
        id: generateId('initiativeProject'),
        tenantId: input.tenantId,
        initiativeId,
        projectId: input.projectId,
        createdAt: input.createdAt,
      })),
      skipDuplicates: true,
    })
}

export async function trackMove(
  tenantId: string,
  goalId: string,
  issueId: string,
  update: {
    status: 'moved' | 'blocked'
    note: string | null
    currentIdentifier: string | null
  }
) {
  await prisma.milestonePromotionMove.updateMany({
    where: { tenantId, goalId, issueId, status: { not: 'moved' } },
    data: update,
  })
}

export async function lockPromotionMoveProjects(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectIds: string[]
) {
  await tx.$queryRaw`SELECT id FROM projects_projects
    WHERE tenant_id = ${tenantId} AND id = ANY(${projectIds}::text[])
    ORDER BY id FOR SHARE`
  await tx.$queryRaw`SELECT id FROM projects_project_teams
    WHERE tenant_id = ${tenantId} AND project_id = ANY(${projectIds}::text[]) AND role = 'lead'
    ORDER BY id FOR SHARE`
}
