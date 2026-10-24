import { assignIssueStructure } from '../issues/index.js'
import { prisma } from '../../db/index.js'

export async function listTaskLists(
  tenantId: string,
  projectId: string,
  includeArchived: boolean
) {
  return prisma.taskList.findMany({
    where: {
      tenantId,
      projectId,
      deletedAt: null,
      ...(includeArchived ? {} : { archivedAt: null }),
    },
    orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
  })
}

export async function retrieveTaskList(tenantId: string, id: string) {
  return prisma.taskList.findFirst({
    where: { tenantId, id, deletedAt: null },
  })
}

export async function createTaskList(
  data: Parameters<typeof prisma.taskList.create>[0]['data']
) {
  return prisma.taskList.create({ data })
}

export async function updateTaskList(
  id: string,
  data: Parameters<typeof prisma.taskList.update>[0]['data']
) {
  return prisma.taskList.update({ where: { id }, data })
}

export async function softDeleteTaskList(id: string, deletedAt: bigint) {
  return prisma.taskList.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function taskListProgress(tenantId: string, taskListId: string) {
  const where = { tenantId, taskListId, deletedAt: null }
  const [total, completed] = await Promise.all([
    prisma.issue.count({ where }),
    prisma.issue.count({
      where: {
        ...where,
        workflowState: { is: { category: 'completed' } },
      },
    }),
  ])
  return { total, completed }
}

export async function countProjectTaskLists(
  tenantId: string,
  projectId: string
) {
  return prisma.taskList.count({
    where: { tenantId, projectId, deletedAt: null },
  })
}

type TaskListLike = {
  id: string
  tenantId: string
  projectId: string
  milestoneId: string | null
}

export async function listProjectIssuesForBreakdown(
  tenantId: string,
  projectId: string
) {
  return prisma.issue.findMany({
    where: { tenantId, projectId, deletedAt: null },
    select: {
      id: true,
      identifier: true,
      title: true,
      status: true,
      taskListId: true,
      milestoneId: true,
      parentIssueId: true,
    },
    orderBy: [{ position: 'asc' }, { identifier: 'asc' }],
  })
}

export async function assignIssuesToTaskList(
  tenantId: string,
  taskList: TaskListLike,
  issueIds: string[],
  actorUserId: string | null,
  timestamp: bigint
) {
  // The Issue domain owns mutation timestamps.
  void timestamp
  return assignIssueStructure(
    tenantId,
    issueIds,
    {
      taskListId: taskList.id,
      ...(taskList.milestoneId ? { milestoneId: taskList.milestoneId } : {}),
    },
    actorUserId,
    { projectId: taskList.projectId }
  )
}
