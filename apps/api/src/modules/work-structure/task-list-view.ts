import type { TaskListRow } from '@876/projects/contracts'
import { taskListViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  archivedCondition,
  dateColumn,
  derivedCondition,
  derivedCounts,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { serializeTaskList } from './task-lists.serializers.js'
import { workProgressBy } from './work-progress.js'

/** Some Issues are done and none is still to do. Canceled ones do not count. */
const COMPLETED: PrismaWhere = {
  AND: [
    {
      issues: {
        some: {
          deletedAt: null,
          workflowState: { is: { category: 'completed' } },
        },
      },
    },
    {
      issues: {
        none: {
          deletedAt: null,
          workflowState: {
            is: { category: { notIn: ['completed', 'canceled'] } },
          },
        },
      },
    },
  ],
}
const STATUSES = { open: { NOT: COMPLETED }, completed: COMPLETED }

/** The task lists of one Project; the request must name it. */
export const taskListList = resourceListHandlers<
  ProjectScopeQuery,
  TaskListRow
>({
  resource: taskListViews,
  scope: PROJECT_SCOPE,
  archives: true,
  model: () => prisma.taskList,
  async where(request, query) {
    const project = await projectMatch(request, query, { required: true })
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          { tenantId: request.tenantId, ...project.data, deletedAt: null },
          searchColumns(query.q, 'name', 'description'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    name: { path: 'name', type: 'text' },
    status: derivedCondition(STATUSES),
    goal: listCondition(ownColumn, 'goalId', true),
    owner: listCondition(ownColumn, 'ownerUserId', true),
    targetDate: dateColumn('targetDate', true),
    createdAt: dateColumn('createdAt'),
    archived: archivedCondition,
  }),
  sortMap: {
    position: (direction) => [{ position: direction }, { name: 'asc' }],
    name: 'name',
    targetDate: 'targetDate',
    createdAt: 'createdAt',
  },
  groups: {
    goal: 'goalId',
    owner: 'ownerUserId',
    status: derivedCounts(STATUSES, (where) =>
      prisma.taskList.count({ where })
    ),
  },
  async items({ tenantId }, ids) {
    const [rows, progress] = await Promise.all([
      prisma.taskList.findMany({
        where: { tenantId, id: { in: ids } },
        include: { goal: { select: { name: true } } },
      }),
      workProgressBy(tenantId, 'taskListId', ids),
    ])
    return rows.map((row) => ({
      ...serializeTaskList(row, progress(row.id)),
      goalName: row.goal?.name ?? null,
    }))
  },
})
