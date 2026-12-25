import {
  normalizeExecutionRole,
  type ExecutionReportListRow,
} from '@876/projects/contracts'
import { executionReportViews } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
} from '../../platform/views/compile.js'
import {
  dateColumn,
  listCondition,
  searchColumns,
  type WrapMatch,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { agentChoices } from './agent-filters.js'
import {
  executedModelWhere,
  REPORT_SUMMARY_SELECT,
} from './delivery.report-repository.js'
import { serializeExecutionReportSummary } from './delivery.serializers.js'

const execution: WrapMatch = (match) => ({ execution: match })

const modelCondition: ViewFieldBuilder = ({ operator, value }) => {
  const match: Prisma.ExecutionWhereInput = Array.isArray(value)
    ? executedModelWhere(value as string[])
    : {
        OR: [
          { modelKey: { not: null } },
          { launchProvenance: { is: { resolvedModel: { not: null } } } },
        ],
      }
  return operator === 'has-any' || operator === 'is-not-empty'
    ? execution({ AND: [match] })
    : execution({ NOT: match })
}

/** `worker` is stored for some implementers and reads as one. */
const roleCondition: ViewFieldBuilder = (input) => {
  const roles = Array.isArray(input.value)
    ? (input.value as string[]).flatMap((role) =>
        role === 'implementer' ? [role, 'worker'] : [role]
      )
    : input.value
  return listCondition(execution, 'role', false)({ ...input, value: roles })
}

const KEYS = {
  model: 'modelKey',
  harness: 'harnessKey',
  provider: 'modelProviderKey',
  route: 'routeKey',
} as const

/** Reports of the Runs a caller may read, across the organization. */
export const executionReportList = resourceListHandlers<
  ProjectScopeQuery,
  ExecutionReportListRow
>({
  resource: executionReportViews,
  scope: PROJECT_SCOPE,
  long: true,
  model: () => prisma.executionReport,
  async where(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return project
    const run = Object.keys(project.data).length
      ? { execution: { run: project.data } }
      : {}
    return {
      data: {
        AND: [
          { tenantId: request.tenantId, ...run },
          searchColumns(query.q, 'title', 'summary'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: { path: 'status' },
    result: { path: 'result', nullable: true },
    kind: { path: 'kind' },
    project: listCondition(
      (match) => execution({ run: match }),
      'projectId',
      false
    ),
    model: modelCondition,
    harness: listCondition(execution, 'harnessKey', true),
    provider: listCondition(execution, 'modelProviderKey', true),
    route: listCondition(execution, 'routeKey', true),
    role: roleCondition,
    submittedAt: dateColumn('submittedAt'),
  }),
  sortMap: { submittedAt: 'submittedAt', title: 'title' },
  groups: {
    status: 'status',
    result: 'result',
    kind: 'kind',
    async role(where: PrismaWhere) {
      const rows = await prisma.execution.findMany({
        where: { reports: { some: where } },
        select: { role: true, _count: { select: { reports: { where } } } },
      })
      const counts = new Map<string | null, number>()
      for (const row of rows) {
        const role = normalizeExecutionRole(row.role)
        counts.set(role, (counts.get(role) ?? 0) + row._count.reports)
      }
      return [...counts].map(([value, count]) => ({ value, count }))
    },
  },
  async options(request, query) {
    const project = await projectMatch(request, query)
    const run = project.data ?? { id: { in: [] } }
    return Object.fromEntries(
      await Promise.all(
        Object.entries(KEYS).map(async ([field, column]) => [
          field,
          await agentChoices(request.tenantId, run, column),
        ])
      )
    )
  },
  async items({ tenantId }, ids) {
    const rows = await prisma.executionReport.findMany({
      where: { tenantId, id: { in: ids } },
      select: REPORT_SUMMARY_SELECT,
    })
    return rows.map(serializeExecutionReportSummary)
  },
})
