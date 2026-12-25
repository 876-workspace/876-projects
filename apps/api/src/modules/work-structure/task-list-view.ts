import type { TaskListRow } from '@876/projects/contracts'
import { taskListViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  archivedCondition,
  dateColumn,
  derivedCondition,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  resourceListHandlers,
  scopeIdSchema,
} from '../list-views/resource-list.js'
import { resolveProject } from '../projects/index.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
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
  { project?: string },
  TaskListRow
>({
  resource: taskListViews,
  scope: { project: scopeIdSchema },
  archives: true,
  model: () => prisma.taskList,
  async where({ tenantId, res }, { project: ref, q }) {
    const project = ref ? await resolveProject(tenantId, ref) : null
    const access = getRequestProjectAccessScope(res)
    if (
      !project ||
      (access && !access.unrestricted && !access.readableIds.has(project.id))
    )
      return { data: null, error: getError('projects/project-not-found') }
    return {
      data: {
        AND: [
          { tenantId, projectId: project.id, deletedAt: null },
          searchColumns(q, 'name', 'description'),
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
    status: (where) =>
      Promise.all(
        Object.entries(STATUSES).map(async ([value, condition]) => ({
          value,
          count: await prisma.taskList.count({
            where: { AND: [where, condition] },
          }),
        }))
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
