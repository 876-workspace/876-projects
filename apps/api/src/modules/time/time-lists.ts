import type {
  TimeEntryListRow,
  TimesheetListRow,
} from '@876/projects/contracts'
import { timeEntryViews, timesheetViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  dateColumn,
  holdsText,
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  readableProjects,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import {
  emptyTotals,
  serializeTimeEntry,
  serializeTimesheet,
  type TimeTotals,
} from './time.serializers.js'

const emptyLast = (column: string) => (direction: 'asc' | 'desc') => [
  { [column]: { sort: direction, nulls: 'last' } },
]

type Minutes = {
  billable: boolean
  _sum: { durationMinutes: number | null }
  _count: { _all: number }
}

/** Adds up billable and other time that the database summed. */
function totalsOf(rows: Minutes[]): TimeTotals {
  const totals = emptyTotals()
  for (const { billable, _sum, _count } of rows) {
    const minutes = _sum.durationMinutes ?? 0
    totals.entryCount += _count._all
    totals.totalMinutes += minutes
    totals[billable ? 'billableMinutes' : 'nonBillableMinutes'] += minutes
  }
  return totals
}

const named = { select: { name: true } } as const

export const timeEntryList = resourceListHandlers<
  ProjectScopeQuery,
  TimeEntryListRow
>({
  resource: timeEntryViews,
  scope: PROJECT_SCOPE,
  model: () => prisma.timeEntry,
  async where(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return project
    const text = holdsText(query.q ?? '')
    return {
      data: {
        AND: [
          { tenantId: request.tenantId, deletedAt: null, ...project.data },
          query.q
            ? {
                OR: [
                  { note: text },
                  {
                    issue: {
                      is: { OR: [{ title: text }, { identifier: text }] },
                    },
                  },
                  { goal: { is: { name: text } } },
                  { taskList: { is: { name: text } } },
                ],
              }
            : {},
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    note: { path: 'note', type: 'text', nullable: true },
    status: { path: 'approvalStatus' },
    person: listCondition(ownColumn, 'userId', false),
    project: listCondition(ownColumn, 'projectId', false),
    billable: { path: 'billable', type: 'boolean' },
    startedAt: dateColumn('startedAt'),
  }),
  sortMap: {
    startedAt: 'startedAt',
    duration: emptyLast('durationMinutes'),
  },
  groups: {
    status: 'approvalStatus',
    person: 'userId',
    project: 'projectId',
  },
  async totals(where) {
    const sums = await prisma.timeEntry.groupBy({
      by: ['billable'],
      where,
      _sum: { durationMinutes: true },
      _count: { _all: true },
    })
    return totalsOf(sums)
  },
  async items({ tenantId }, ids) {
    const rows = await prisma.timeEntry.findMany({
      where: { tenantId, id: { in: ids } },
      include: {
        project: named,
        goal: named,
        taskList: named,
        issue: { select: { id: true, identifier: true, title: true } },
      },
    })
    return rows.map(({ project, goal, taskList, issue, ...row }) => ({
      ...serializeTimeEntry(row),
      projectName: project.name,
      issue,
      goalName: goal?.name ?? null,
      taskListName: taskList?.name ?? null,
    }))
  },
})

/** Entries the caller may see; a timesheet can mix many projects. */
function visibleEntries(request: ListRequest): PrismaWhere {
  const readable = readableProjects(request)
  return {
    deletedAt: null,
    ...(readable ? { projectId: { in: readable } } : {}),
  }
}

export const timesheetList = resourceListHandlers<object, TimesheetListRow>({
  resource: timesheetViews,
  model: () => prisma.timesheet,
  where: async (request, { q }) => ({
    data: {
      AND: [
        { tenantId: request.tenantId },
        // Someone else's sheet that holds only hidden projects stays hidden.
        readableProjects(request)
          ? {
              OR: [
                { userId: request.viewer.userId ?? '' },
                { entries: { some: visibleEntries(request) } },
              ],
            }
          : {},
        q ? { note: holdsText(q) } : {},
      ],
    },
    error: null,
  }),
  fieldMap: () => ({
    status: { path: 'status' },
    person: listCondition(ownColumn, 'userId', false),
    decidedBy: listCondition(ownColumn, 'decidedBy', true),
    periodStart: dateColumn('periodStart'),
    submittedAt: dateColumn('submittedAt', true),
    decidedAt: dateColumn('decidedAt', true),
  }),
  sortMap: {
    periodStart: 'periodStart',
    submittedAt: emptyLast('submittedAt'),
    decidedAt: emptyLast('decidedAt'),
  },
  groups: { status: 'status', person: 'userId' },
  async items(request, ids) {
    const { tenantId } = request
    const [rows, sums] = await Promise.all([
      prisma.timesheet.findMany({ where: { tenantId, id: { in: ids } } }),
      prisma.timeEntry.groupBy({
        by: ['timesheetId', 'billable'],
        where: {
          tenantId,
          timesheetId: { in: ids },
          ...visibleEntries(request),
        },
        _sum: { durationMinutes: true },
        _count: { _all: true },
      }),
    ])
    return rows.map((row) => ({
      ...serializeTimesheet(row),
      totals: totalsOf(sums.filter((sum) => sum.timesheetId === row.id)),
    }))
  },
})
