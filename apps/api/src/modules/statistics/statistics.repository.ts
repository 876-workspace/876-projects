import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { goalWhere } from './datasets/goals.js'
import {
  and,
  issueSource,
  OPEN_CATEGORIES,
  type IssuePredicate,
} from './datasets/issues.js'
import { projectScopeWhere } from './datasets/projects.js'
import type {
  CalcBreakdownRow,
  CalcInput,
  CalcResult,
} from './statistics.types.js'

/** Execution statuses that count as a failure. `canceled` is not one. */
export const FAILED_EXECUTION_STATUSES = [
  'failed',
  'killed',
  'interrupted',
  'quota-exhausted',
] as const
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

export function rows(
  found: readonly { key: string; n: number }[],
  limit: number
): CalcBreakdownRow[] {
  return found
    .map((row) => ({ key: row.key, label: label(row.key), value: row.n }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
    .slice(0, limit)
}

export function thresholds(spine: readonly { start: number; end: number }[]) {
  return [...spine.map((bucket) => bucket.start), spine[spine.length - 1]!.end]
}

/** Splits `width_bucket` indexes (1-based) into one count per spine bucket. */
export function seriesFrom(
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

/* -------------------------------- Issues -------------------------------- */

const ISSUE_DIMENSIONS: Record<string, Prisma.Sql> = {
  'status-category': Prisma.raw('ws.category'),
  priority: Prisma.raw('i.priority'),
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
  const { from, dateColumn } = issueSource(
    input,
    predicate,
    filterConditions(input, ISSUE_DIMENSIONS)
  )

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

export function executionScope(scope: CalcInput['scope']): Prisma.Sql[] {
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

/** End reasons of a session that someone or a quota stopped. */
const STOPPED_END_REASONS = '^(canceled|usage-limit)'
/** End reasons that make an interrupted session a failed one. */
const FAULT_END_REASONS =
  '^(auth|command-not-accepted|crashed|exited-without-report|lost|max-runtime|oom|permission-denied|startup-failed|startup-timeout|timed-out)'

export function executionMetricSql(input: CalcInput) {
  const conditions = [
    Prisma.sql`e.tenant_id = ${input.tenantId}`,
    ...executionScope(input.scope),
    ...(input.access
      ? [
          Prisma.sql`r.project_id = ANY(${[...input.access.projectIds]}::text[])`,
        ]
      : []),
    Prisma.sql`((e.status IN ('failed', 'killed') AND COALESCE(e.termination_reason, '') !~ ${STOPPED_END_REASONS}) OR (e.status = 'interrupted' AND e.termination_reason ~ ${FAULT_END_REASONS}))`,
    ...filterConditions(input, EXECUTION_DIMENSIONS),
  ]
  const finished = Prisma.raw('e.finished_at')
  if (!input.window) throw new Error('A flow metric needs a window.')
  conditions.push(
    Prisma.sql`${finished} >= ${input.window.from}::bigint AND ${finished} < ${input.window.to}::bigint`
  )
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

export async function countExecutions(input: CalcInput): Promise<CalcResult> {
  const sql = executionMetricSql(input)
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
  and.push(...projectScopeWhere(input))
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
    where: { ...goalWhere(input), status: 'open' },
  })

  return { value, series: null, breakdown: null }
}
