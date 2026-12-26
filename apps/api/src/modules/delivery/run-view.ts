import type { RunListRow } from '@876/projects/contracts'
import { runViews } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { ViewFieldBuilder } from '../../platform/views/compile.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { sessionIdentity } from '../agent-sessions/agent-session.mapper.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { teamOptions } from '../list-views/request-teams.js'
import { agentChoices } from './agent-filters.js'
import { usageByRun } from './delivery.usage.js'
import { runPullRequests } from './run-pull-requests.js'

/** Blocked or failed, or with a worker or a check that failed. */
function needsAttention(tenantId: string): Prisma.RunWhereInput {
  // Naming the tenant lets the database find the failures by index.
  const failed = { tenantId, status: 'failed' }
  return {
    status: { not: 'canceled' },
    OR: [
      { status: { in: ['blocked', 'failed'] } },
      { executions: { some: failed } },
      { verifications: { some: failed } },
    ],
  }
}

/** Runs that one of these agents worked on. */
const usedBy =
  (column: 'harnessKey' | 'modelKey'): ViewFieldBuilder =>
  ({ operator, value }) => {
    const match = {
      [column]: Array.isArray(value) ? { in: value } : { not: null },
    }
    return operator === 'has-any' || operator === 'is-not-empty'
      ? { executions: { some: match } }
      : { executions: { none: match } }
  }

/** These no longer work, though not all of them record when they stopped. */
const ENDED = new Set(['completed', 'failed', 'canceled'])

const ROW = {
  id: true,
  number: true,
  title: true,
  summary: true,
  status: true,
  issueId: true,
  projectId: true,
  createdByUserId: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  project: { select: { name: true } },
  issue: { select: { id: true, identifier: true, title: true } },
  verifications: { select: { status: true } },
  executions: {
    orderBy: [{ startedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    select: {
      parentExecutionId: true,
      identitySources: true,
      harnessKey: true,
      harnessVersion: true,
      rawModelIdentifier: true,
      modelKey: true,
      rawReasoningEffort: true,
      reasoningEffort: true,
      role: true,
      runtimeBinding: {
        select: { harness: true, model: true, reasoningEffort: true },
      },
      assignedTasks: { select: { status: true } },
    },
  },
} satisfies Prisma.RunSelect

type RunRow = Prisma.RunGetPayload<{ select: typeof ROW }>

/** The newest agent that no other agent started. */
function leadAgent({ executions }: RunRow): RunListRow['agent'] {
  const lead =
    executions.find((execution) => execution.parentExecutionId === null) ??
    executions[0]
  if (!lead) return null
  const { role, harness, model, reasoningEffort } = sessionIdentity(lead)
  return {
    role,
    harness: harness.value,
    model: model.value,
    effort: reasoningEffort.value,
  }
}

/** Delivery runs, across the organization or inside one Project. */
export const runList = resourceListHandlers<ProjectScopeQuery, RunListRow>({
  resource: runViews,
  scope: PROJECT_SCOPE,
  long: true,
  model: () => prisma.run,
  async where(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          // A deleted Issue takes its Runs with it, as in progress counts.
          {
            tenantId: request.tenantId,
            ...project.data,
            issue: { is: { deletedAt: null } },
          },
          query.q
            ? {
                OR: [
                  searchColumns(query.q, 'title', 'summary'),
                  {
                    issue: {
                      is: {
                        identifier: { contains: query.q, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              }
            : {},
        ],
      },
      error: null,
    }
  },
  fieldMap: ({ tenantId }) => ({
    title: { path: 'title', type: 'text' },
    status: { path: 'status' },
    attention: ({ value }) =>
      value === false
        ? { NOT: needsAttention(tenantId) }
        : needsAttention(tenantId),
    project: listCondition(ownColumn, 'projectId', false),
    team: listCondition((issue) => ({ issue: { is: issue } }), 'teamId', true),
    owner: listCondition(ownColumn, 'createdByUserId', true),
    harness: usedBy('harnessKey'),
    model: usedBy('modelKey'),
    startedAt: dateColumn('startedAt', true),
    completedAt: dateColumn('completedAt', true),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: {
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    title: 'title',
    status: 'status',
  },
  groups: {
    status: 'status',
    project: 'projectId',
    owner: 'createdByUserId',
  },
  async options(request, query) {
    const project = await projectMatch(request, query)
    const run = project.data ?? { id: { in: [] } }
    const [team, harness, model] = await Promise.all([
      teamOptions(request),
      agentChoices(request.tenantId, run, 'harnessKey'),
      agentChoices(request.tenantId, run, 'modelKey'),
    ])
    return { team, harness, model }
  },
  async items({ tenantId }, ids) {
    const [rows, usage] = await Promise.all([
      prisma.run.findMany({
        where: { tenantId, id: { in: ids } },
        select: ROW,
      }),
      usageByRun(tenantId, ids),
    ])
    const pullRequests = await runPullRequests(tenantId, rows)
    const now = nowUnixSeconds()
    return rows.map((row) => {
      const startedAt = nullableFromDbUnixSeconds(row.startedAt)
      const completedAt = nullableFromDbUnixSeconds(row.completedAt)
      const updatedAt = fromDbUnixSeconds(row.updatedAt)
      const endedAt = completedAt ?? (ENDED.has(row.status) ? updatedAt : now)
      const tasks = row.executions
        .flatMap((execution) => execution.assignedTasks)
        .filter((task) => !['canceled', 'skipped'].includes(task.status))
      return {
        id: row.id,
        number: row.number,
        title: row.title,
        summary: row.summary,
        status: row.status as RunListRow['status'],
        issue: row.issue,
        projectId: row.projectId,
        projectName: row.project.name,
        ownerUserId: row.createdByUserId,
        agent: leadAgent(row),
        workerCount: row.executions.filter(
          (execution) => execution.parentExecutionId !== null
        ).length,
        startedAt,
        completedAt,
        durationSeconds:
          startedAt === null ? null : Math.max(endedAt - startedAt, 0),
        tokens: usage.get(row.id)?.tokens ?? null,
        apiValue: usage.get(row.id)?.apiValue ?? null,
        tasks: {
          total: tasks.length,
          completed: tasks.filter((task) => task.status === 'completed').length,
        },
        checks: {
          total: row.verifications.length,
          failed: row.verifications.filter((check) => check.status === 'failed')
            .length,
        },
        pullRequests: pullRequests.get(row.id) ?? [],
        createdAt: fromDbUnixSeconds(row.createdAt),
        updatedAt,
      }
    })
  },
})
