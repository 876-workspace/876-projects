import { prisma } from '../../db/index.js'

export type VocabularyIssueRow = {
  id: string
  projectId: string | null
  typeKey: string
  goalId: string | null
  cycleId: string | null
  createdAt: bigint | number
  deletedAt: bigint | number | null
}

export type VocabularyGoalRow = {
  id: string
  projectId: string
  createdAt: bigint | number
  deletedAt: bigint | number | null
}

export async function listVocabularyIssues(
  tenantId: string,
  filter: { projectId?: string }
): Promise<VocabularyIssueRow[]> {
  const rows = await prisma.issue.findMany({
    where: {
      tenantId,
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
    },
    select: {
      id: true,
      projectId: true,
      typeKey: true,
      goalId: true,
      cycleId: true,
      createdAt: true,
      deletedAt: true,
    },
    orderBy: [{ id: 'asc' }],
  })
  return rows
}

export async function listVocabularyGoals(
  tenantId: string,
  filter: { projectId?: string }
): Promise<VocabularyGoalRow[]> {
  const rows = await prisma.goal.findMany({
    where: {
      tenantId,
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
    },
    select: {
      id: true,
      projectId: true,
      createdAt: true,
      deletedAt: true,
    },
    orderBy: [{ id: 'asc' }],
  })
  return rows
}
