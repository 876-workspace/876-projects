import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  CalcBreakdownRow,
  CalcInput,
  CalcResult,
  ReadAccess,
} from './statistics.types.js'

/** Workflow categories that count as open work. */
export const OPEN_CATEGORIES = ['backlog', 'unstarted', 'started'] as const
export const WEEK_SECONDS = 7 * 24 * 60 * 60
/** Execution statuses that count as a failure. `canceled` is not one. */
export const FAILED_EXECUTION_STATUSES = [
  'failed',
  'killed',
  'interrupted',
  'quota-exhausted',
] as const
export const RUNNING_EXECUTION_STATUSES = ['queued', 'running'] as const

export type IssuePredicate =
  | 'open'
  | 'in-progress'
  | 'blocked'
  | 'overdue'
  | 'due-soon'
  | 'unassigned'
  | 'unestimated'
  | 'created'
  | 'completed'

export type ExecutionPredicate = 'running' | 'failed'
export type ProjectPredicate = 'active' | 'at-risk'

const LABELS: Record<string, string> = {
  backlog: 'Backlog',
  unstarted: 'Unstarted',
  started: 'Started',
  completed: 'Completed',
  canceled: 'Canceled',
  none: 'No priority',
  'no-signal': 'No signal',
  'on-track': 'On track',
  'at-risk': 'At risk',
  'off-track': 'Off track',
  'quota-exhausted': 'Quota exhausted',
}

function label(key: string): string {
  if (LABELS[key]) return LABELS[key]
  const words = key.replace(/[-_]/g, ' ')
  return `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`
}

function rows(
  found: readonly { key: string; n: number }[],
  limit: number
): CalcBreakdownRow[] {
  return found
    .map((row) => ({ key: row.key, label: label(row.key), value: row.n }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
    .slice(0, limit)
}

function thresholds(spine: readonly { start: number; end: number }[]) {
  return [...spine.map((bucket) => bucket.start), spine[spine.length - 1]!.end]
}

/** Splits `width_bucket` indexes (1-based) into one count per spine bucket. */
function seriesFrom(
  found: readonly { idx: number; n: number }[],
  length: number
): number[] {
  const series = Array.from({ length }, () => 0)
  for (const row of found) {
    const position = Number(row.idx) - 1
    if (position >= 0 && position < length) series[position] = Number(row.n)
  }
  return series
}

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0)

const and = (conditions: readonly Prisma.Sql[]) =>
  Prisma.join(conditions as Prisma.Sql[], ' AND ')

/* -------------------------------- Issues -------------------------------- */

const ISSUE_DIMENSIONS: Record<string, Prisma.Sql> = {
  'status-category': Prisma.raw('ws.category'),
  priority: Prisma.raw('i.priority'),
}

function issueAccess(access: ReadAccess | null): Prisma.Sql[] {
  if (!access) return []
  const projectIds = [...access.projectIds]
  const workspace = access.allowShared
    ? Prisma.sql`i.project_id IS NULL`
    : access.teamIds !== undefined
      ? Prisma.sql`(i.project_id IS NULL AND i.team_id = ANY(${[...access.teamIds]}::text[]))`
      : Prisma.sql`FALSE`
  const conditions = [
    Prisma.sql`(i.project_id = ANY(${projectIds}::text[]) OR ${workspace})`,
  ]
  if (access.teamIds !== undefined)
    conditions.push(
      Prisma.sql`(i.team_id IS NULL OR i.team_id = ANY(${[...access.teamIds]}::text[]))`
    )
  return conditions
}

function issueScope(scope: CalcInput['scope']): Prisma.Sql[] {
  switch (scope.type) {
    case 'organization':
      return []
    case 'project':
      return [Prisma.sql`i.project_id = ${scope.id}`]
    case 'goal':
      return [Prisma.sql`i.goal_id = ${scope.id}`]
    case 'team':
      return [Prisma.sql`i.team_id = ${scope.id}`]
    case 'user':
      return [Prisma.sql`i.assignee_user_id = ${scope.id}`]
  }
}

const openCategory = Prisma.sql`ws.category = ANY(${[...OPEN_CATEGORIES]}::text[])`

function issuePredicate(
  predicate: IssuePredicate,
  input: CalcInput
): { conditions: Prisma.Sql[]; dateColumn: Prisma.Sql | null } {
  const now = input.now
  switch (predicate) {
    case 'open':
      return { conditions: [openCategory], dateColumn: null }
    case 'in-progress':
      return {
        conditions: [Prisma.sql`ws.category = 'started'`],
        dateColumn: null,
      }
    case 'blocked':
      // A "blocks" relation points from the blocker (source) to the blocked Issue (target).
      return {
        conditions: [
          openCategory,
          Prisma.sql`EXISTS (
            SELECT 1
            FROM projects_issue_relations r
            JOIN projects_issues blocker
              ON blocker.id = r.source_issue_id AND blocker.tenant_id = r.tenant_id
            JOIN projects_workflow_states blocker_state
              ON blocker_state.id = blocker.workflow_state_id
              AND blocker_state.tenant_id = blocker.tenant_id
            WHERE r.tenant_id = i.tenant_id
              AND r.target_issue_id = i.id
              AND r.type = 'blocks'
              AND blocker.deleted_at IS NULL
              AND blocker_state.category = ANY(${[...OPEN_CATEGORIES]}::text[])
          )`,
        ],
        dateColumn: null,
      }
    case 'overdue':
      return {
        conditions: [
          openCategory,
          Prisma.sql`i.due_date IS NOT NULL AND i.due_date < ${now}::bigint`,
        ],
        dateColumn: null,
      }
    case 'due-soon':
      return {
        conditions: [
          openCategory,
          Prisma.sql`i.due_date >= ${now}::bigint AND i.due_date < ${now + WEEK_SECONDS}::bigint`,
        ],
        dateColumn: null,
      }
    case 'unassigned':
      return {
        conditions: [openCategory, Prisma.sql`i.assignee_user_id IS NULL`],
        dateColumn: null,
      }
    case 'unestimated':
      return {
        conditions: [openCategory, Prisma.sql`i.estimate IS NULL`],
        dateColumn: null,
      }
    case 'created':
      return { conditions: [], dateColumn: Prisma.raw('i.created_at') }
    case 'completed':
      return {
        conditions: [Prisma.sql`ws.category = 'completed'`],
        dateColumn: Prisma.raw('i.completed_at'),
      }
  }
}

function withWindow(
  conditions: Prisma.Sql[],
  dateColumn: Prisma.Sql | null,
  input: CalcInput
): Prisma.Sql[] {
  if (!dateColumn) return conditions
  if (!input.window) throw new Error('A flow metric needs a window.')
  return [
    ...conditions,
    Prisma.sql`${dateColumn} >= ${input.window.from}::bigint AND ${dateColumn} < ${input.window.to}::bigint`,
  ]
}

function filterConditions(
  input: CalcInput,
  dimensions: Record<string, Prisma.Sql>
): Prisma.Sql[] {
  return Object.entries(input.filters).map(([key, value]) => {
    const column = dimensions[key]
    if (!column) throw new Error(`Unknown filter "${key}".`)
    return Prisma.sql`${column} = ${value}`
  })
}

/** The SQL behind one Issue metric, exposed so tests can read it without a database. */
export function issueMetricSql(input: CalcInput, predicate: IssuePredicate) {
  const { conditions, dateColumn } = issuePredicate(predicate, input)
  const where = and([
    Prisma.sql`i.tenant_id = ${input.tenantId}`,
    Prisma.sql`i.deleted_at IS NULL`,
    ...issueScope(input.scope),
    ...issueAccess(input.access),
    ...filterConditions(input, ISSUE_DIMENSIONS),
    ...withWindow(conditions, dateColumn, input),
  ])
  const from = Prisma.sql`
    FROM projects_issues i
    JOIN projects_workflow_states ws
      ON ws.id = i.workflow_state_id AND ws.tenant_id = i.tenant_id
    WHERE ${where}`

  return {
    total: Prisma.sql`SELECT count(*)::int AS n ${from}`,
    series: (spine: NonNullable<CalcInput['spine']>) =>
      Prisma.sql`SELECT width_bucket(${dateColumn ?? Prisma.raw('i.created_at')}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n ${from} GROUP BY idx`,
    breakdown: (dimension: string) => {
      const column = ISSUE_DIMENSIONS[dimension]
      if (!column) throw new Error(`Unknown breakdown "${dimension}".`)
      return Prisma.sql`SELECT ${column} AS key, count(*)::int AS n ${from} GROUP BY ${column}`
    },
  }
}

export async function countIssues(
  input: CalcInput,
  predicate: IssuePredicate
): Promise<CalcResult> {
  const sql = issueMetricSql(input, predicate)
  const [counted, breakdown] = await Promise.all([
    input.spine && input.spine.length > 0
      ? prisma.$queryRaw<{ idx: number; n: number }[]>(sql.series(input.spine))
      : prisma.$queryRaw<{ n: number }[]>(sql.total),
    input.breakdown
      ? prisma.$queryRaw<{ key: string; n: number }[]>(
          sql.breakdown(input.breakdown)
        )
      : Promise.resolve(null),
  ])
  const series =
    input.spine && input.spine.length > 0
      ? seriesFrom(counted as { idx: number; n: number }[], input.spine.length)
      : null

  return {
    value: series ? sum(series) : Number(counted[0]?.n ?? 0),
    series,
    breakdown: breakdown ? rows(breakdown, input.limit) : null,
  }
}

/* ------------------------------- Executions ------------------------------ */

const EXECUTION_DIMENSIONS: Record<string, Prisma.Sql> = {
  status: Prisma.raw('e.status'),
}

function executionScope(scope: CalcInput['scope']): Prisma.Sql[] {
  switch (scope.type) {
    case 'organization':
      return []
    case 'project':
      return [Prisma.sql`r.project_id = ${scope.id}`]
    case 'user':
      return [Prisma.sql`r.created_by_user_id = ${scope.id}`]
    default:
      throw new Error(`Executions have no ${scope.type} scope.`)
  }
}

export function executionMetricSql(
  input: CalcInput,
  predicate: ExecutionPredicate
) {
  const statuses =
    predicate === 'running'
      ? RUNNING_EXECUTION_STATUSES
      : FAILED_EXECUTION_STATUSES
  const conditions = [
    Prisma.sql`e.tenant_id = ${input.tenantId}`,
    ...executionScope(input.scope),
    ...(input.access
      ? [
          Prisma.sql`r.project_id = ANY(${[...input.access.projectIds]}::text[])`,
        ]
      : []),
    Prisma.sql`e.status = ANY(${[...statuses]}::text[])`,
    ...filterConditions(input, EXECUTION_DIMENSIONS),
  ]
  const finished = Prisma.raw('e.finished_at')
  if (predicate === 'failed') {
    if (!input.window) throw new Error('A flow metric needs a window.')
    conditions.push(
      Prisma.sql`${finished} >= ${input.window.from}::bigint AND ${finished} < ${input.window.to}::bigint`
    )
  }
  const from = Prisma.sql`
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = e.tenant_id
    WHERE ${and(conditions)}`

  return {
    total: Prisma.sql`SELECT count(*)::int AS n ${from}`,
    series: (spine: NonNullable<CalcInput['spine']>) =>
      Prisma.sql`SELECT width_bucket(${finished}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n ${from} GROUP BY idx`,
    breakdown: (dimension: string) => {
      const column = EXECUTION_DIMENSIONS[dimension]
      if (!column) throw new Error(`Unknown breakdown "${dimension}".`)
      return Prisma.sql`SELECT ${column} AS key, count(*)::int AS n ${from} GROUP BY ${column}`
    },
  }
}

export async function countExecutions(
  input: CalcInput,
  predicate: ExecutionPredicate
): Promise<CalcResult> {
  const sql = executionMetricSql(input, predicate)
  const [counted, breakdown] = await Promise.all([
    input.spine && input.spine.length > 0
      ? prisma.$queryRaw<{ idx: number; n: number }[]>(sql.series(input.spine))
      : prisma.$queryRaw<{ n: number }[]>(sql.total),
    input.breakdown
      ? prisma.$queryRaw<{ key: string; n: number }[]>(
          sql.breakdown(input.breakdown)
        )
      : Promise.resolve(null),
  ])
  const series =
    input.spine && input.spine.length > 0
      ? seriesFrom(counted as { idx: number; n: number }[], input.spine.length)
      : null

  return {
    value: series ? sum(series) : Number(counted[0]?.n ?? 0),
    series,
    breakdown: breakdown ? rows(breakdown, input.limit) : null,
  }
}

/* -------------------------------- Projects ------------------------------- */

export function projectWhere(
  input: CalcInput,
  predicate: ProjectPredicate
): Prisma.ProjectWhereInput {
  const statusFilter = input.filters.status
  const healthFilter = input.filters.health
  const where: Prisma.ProjectWhereInput = {
    tenantId: input.tenantId,
    archivedAt: null,
    ...(predicate === 'active'
      ? { status: statusFilter ?? { in: ['planned', 'active'] } }
      : {
          status: { notIn: ['completed', 'canceled'] },
          health: healthFilter ?? { in: ['at-risk', 'off-track'] },
        }),
  }
  const and: Prisma.ProjectWhereInput[] = []
  if (statusFilter && predicate === 'active')
    and.push({ status: { in: ['planned', 'active'] } })
  if (healthFilter && predicate === 'at-risk')
    and.push({ health: { in: ['at-risk', 'off-track'] } })
  // The Team that owns a Project is its lead Team.
  if (input.scope.type === 'team')
    and.push({
      teams: {
        some: {
          tenantId: input.tenantId,
          teamId: input.scope.id,
          role: 'lead',
        },
      },
    })
  if (input.access) and.push({ id: { in: [...input.access.projectIds] } })
  if (and.length > 0) where.AND = and

  return where
}

export async function countProjects(
  input: CalcInput,
  predicate: ProjectPredicate
): Promise<CalcResult> {
  const where = projectWhere(input, predicate)
  const field = predicate === 'active' ? 'status' : 'health'
  const [value, breakdown] = await Promise.all([
    prisma.project.count({ where }),
    input.breakdown
      ? prisma.project.groupBy({
          by: [field],
          where,
          _count: { _all: true },
        })
      : Promise.resolve(null),
  ])

  return {
    value,
    series: null,
    breakdown: breakdown
      ? rows(
          breakdown.map((row) => ({
            key: String((row as Record<string, unknown>)[field]),
            n: row._count._all,
          })),
          input.limit
        )
      : null,
  }
}

/* --------------------------------- Goals --------------------------------- */

export async function countOpenGoals(input: CalcInput): Promise<CalcResult> {
  if (
    input.scope.type === 'project' &&
    input.access &&
    !input.access.projectIds.includes(input.scope.id)
  )
    return { value: 0, series: null, breakdown: null }

  const value = await prisma.goal.count({
    where: {
      tenantId: input.tenantId,
      deletedAt: null,
      status: 'open',
      ...(input.scope.type === 'project'
        ? { projectId: input.scope.id }
        : input.access
          ? { projectId: { in: [...input.access.projectIds] } }
          : {}),
    },
  })

  return { value, series: null, breakdown: null }
}
