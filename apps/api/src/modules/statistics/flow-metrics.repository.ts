import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  assertHistory,
  earliestEventAt,
  inWindow,
  scopeChangeEntries,
  windowOf,
} from './datasets/issue-history.js'
import { and, issueAccess, issueScope, issueSource } from './datasets/issues.js'
import { rows, seriesFrom, thresholds } from './statistics.repository.js'
import {
  MetricUnavailableError,
  type CalcInput,
  type CalcResult,
} from './statistics.types.js'

export type FlowPredicate =
  | 'cycle-time'
  | 'lead-time'
  | 'reopened'
  | 'reopen-rate'
  | 'scope-added'
  | 'scope-removed'
  | 'time-in-status'

type Spine = NonNullable<CalcInput['spine']>

/* ------------------------------ Completed Issues ------------------------- */

const completedFrom = (input: CalcInput, extra: Prisma.Sql[] = []) =>
  issueSource(input, 'completed', extra).from

const median = (duration: Prisma.Sql) =>
  Prisma.sql`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${duration})`

/** The SQL behind cycle time and lead time. */
export function durationMetricSql(
  input: CalcInput,
  predicate: 'cycle-time' | 'lead-time'
) {
  const cycle = predicate === 'cycle-time'
  const duration = cycle
    ? Prisma.raw('(i.completed_at - i.started_at)')
    : Prisma.raw('(i.completed_at - i.created_at)')
  const from = completedFrom(
    input,
    cycle
      ? [
          Prisma.sql`i.started_at IS NOT NULL AND i.completed_at >= i.started_at`,
        ]
      : [Prisma.sql`i.completed_at >= i.created_at`]
  )

  return {
    total: Prisma.sql`SELECT count(*)::int AS n, ${median(duration)}::float AS p50, percentile_cont(0.85) WITHIN GROUP (ORDER BY ${duration})::float AS p85 ${from}`,
    series: (spine: Spine) =>
      Prisma.sql`SELECT width_bucket(i.completed_at, ${thresholds(spine)}::bigint[])::int AS idx, ${median(duration)}::float AS p50 ${from} GROUP BY idx`,
  }
}

async function durationMetric(
  input: CalcInput,
  predicate: 'cycle-time' | 'lead-time'
): Promise<CalcResult> {
  const sql = durationMetricSql(input, predicate)
  const spine = input.spine && input.spine.length > 0 ? input.spine : null
  const [[total], series] = await Promise.all([
    prisma.$queryRaw<{ n: number; p50: number | null; p85: number | null }[]>(
      sql.total
    ),
    spine
      ? prisma.$queryRaw<{ idx: number; p50: number | null }[]>(
          sql.series(spine)
        )
      : Promise.resolve(null),
  ])
  if (!total || Number(total.n) === 0 || total.p50 === null)
    throw new MetricUnavailableError(
      'metrics/nothing-to-measure',
      'No Issue finished in this period, so there is no time to measure.'
    )
  const p50 = Math.round(Number(total.p50))

  return {
    value: p50,
    series:
      spine && series
        ? Array.from({ length: spine.length }, (_, index) => {
            const found = series.find((row) => Number(row.idx) - 1 === index)
            return found?.p50 === null || found === undefined
              ? null
              : Math.round(Number(found.p50))
          })
        : null,
    breakdown: input.breakdown
      ? [
          { key: 'p50', label: 'Median (p50)', value: p50 },
          {
            key: 'p85',
            label: '85th percentile (p85)',
            value: Math.round(Number(total.p85)),
          },
        ].slice(0, Math.max(input.limit, 1))
      : null,
  }
}

/* ------------------------------ Reopened Issues -------------------------- */

export function reopenedMetricSql(input: CalcInput) {
  const from = Prisma.sql`
    FROM projects_issue_events e
    JOIN projects_issues i ON i.id = e.issue_id AND i.tenant_id = e.tenant_id
    WHERE ${and([
      Prisma.sql`e.tenant_id = ${input.tenantId}`,
      Prisma.sql`e.type = 'reopened'`,
      Prisma.sql`i.deleted_at IS NULL`,
      Prisma.sql`i.archived_at IS NULL`,
      ...issueScope(input.scope),
      ...issueAccess(input.access),
      inWindow(input, Prisma.raw('e.created_at')),
    ])}`

  return {
    total: Prisma.sql`SELECT count(DISTINCT e.issue_id)::int AS n ${from}`,
    series: (spine: Spine) =>
      Prisma.sql`SELECT width_bucket(e.created_at, ${thresholds(spine)}::bigint[])::int AS idx, count(DISTINCT e.issue_id)::int AS n ${from} GROUP BY idx`,
  }
}

export function completedCountSql(input: CalcInput) {
  const from = completedFrom(input)

  return {
    total: Prisma.sql`SELECT count(*)::int AS n ${from}`,
    series: (spine: Spine) =>
      Prisma.sql`SELECT width_bucket(i.completed_at, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n ${from} GROUP BY idx`,
  }
}

type Counted = { idx: number; n: number }

async function reopenedMetric(input: CalcInput): Promise<CalcResult> {
  const sql = reopenedMetricSql(input)
  const spine = input.spine && input.spine.length > 0 ? input.spine : null
  const [[total], series] = await Promise.all([
    prisma.$queryRaw<{ n: number }[]>(sql.total),
    spine ? prisma.$queryRaw<Counted[]>(sql.series(spine)) : null,
  ])

  return {
    value: Number(total?.n ?? 0),
    series: spine && series ? seriesFrom(series, spine.length) : null,
    breakdown: null,
  }
}

const basisPoints = (reopened: number, completed: number) =>
  Math.round((reopened / completed) * 10_000)

async function reopenRate(input: CalcInput): Promise<CalcResult> {
  const reopened = reopenedMetricSql(input)
  const completed = completedCountSql(input)
  const spine = input.spine && input.spine.length > 0 ? input.spine : null
  const [[reopenedTotal], [completedTotal], reopenedSeries, completedSeries] =
    await Promise.all([
      prisma.$queryRaw<{ n: number }[]>(reopened.total),
      prisma.$queryRaw<{ n: number }[]>(completed.total),
      spine ? prisma.$queryRaw<Counted[]>(reopened.series(spine)) : null,
      spine ? prisma.$queryRaw<Counted[]>(completed.series(spine)) : null,
    ])
  const done = Number(completedTotal?.n ?? 0)
  if (done === 0)
    throw new MetricUnavailableError(
      'metrics/nothing-to-measure',
      'No Issue was completed in this period, so there is no rate to measure.'
    )
  let series: (number | null)[] | null = null
  if (spine && reopenedSeries && completedSeries) {
    const again = seriesFrom(reopenedSeries, spine.length)
    const finished = seriesFrom(completedSeries, spine.length)
    series = finished.map((count, index) =>
      count === 0 ? null : basisPoints(again[index]!, count)
    )
  }

  return {
    value: basisPoints(Number(reopenedTotal?.n ?? 0), done),
    series,
    breakdown: null,
  }
}

/* ------------------------------ Scope changes ---------------------------- */

export function scopeChangeSql(
  input: CalcInput,
  direction: 'added' | 'removed'
) {
  const entries = scopeChangeEntries(input, direction)

  return {
    total: Prisma.sql`SELECT count(*)::int AS n FROM (${entries}) t`,
    series: (spine: Spine) =>
      Prisma.sql`SELECT width_bucket(ts, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n FROM (${entries}) t GROUP BY idx`,
  }
}

async function scopeChange(
  input: CalcInput,
  direction: 'added' | 'removed'
): Promise<CalcResult> {
  const sql = scopeChangeSql(input, direction)
  const spine = input.spine && input.spine.length > 0 ? input.spine : null
  const [[total], series] = await Promise.all([
    prisma.$queryRaw<{ n: number }[]>(sql.total),
    spine ? prisma.$queryRaw<Counted[]>(sql.series(spine)) : null,
  ])

  return {
    value: Number(total?.n ?? 0),
    series: spine && series ? seriesFrom(series, spine.length) : null,
    breakdown: null,
  }
}

/* ------------------------------ Time in status --------------------------- */

export function timeInStatusSql(input: CalcInput) {
  const done = completedFrom(input)

  return Prisma.sql`
    WITH done AS (
      SELECT i.id, i.team_id, i.created_at, i.completed_at ${done}
    ),
    segments AS (
      SELECT
        e.from_value,
        d.team_id,
        GREATEST(
          e.created_at - COALESCE(
            LAG(e.created_at) OVER (PARTITION BY e.issue_id ORDER BY e.created_at, e.ordinal),
            d.created_at
          ),
          0
        ) AS secs
      FROM done d
      JOIN projects_issue_events e
        ON e.issue_id = d.id
        AND e.tenant_id = ${input.tenantId}
        AND e.type = 'status-changed'
        AND e.created_at <= d.completed_at
    ),
    categorized AS (
      SELECT
        (
          SELECT s.category
          FROM projects_workflow_states s
          WHERE s.tenant_id = ${input.tenantId} AND s.key = segments.from_value
          ORDER BY (s.team_id IS NOT DISTINCT FROM segments.team_id) DESC
          LIMIT 1
        ) AS category,
        segments.secs
      FROM segments
    )
    SELECT categorized.category AS key, sum(categorized.secs)::float AS total
    FROM categorized
    WHERE categorized.category IS NOT NULL
    GROUP BY categorized.category`
}

async function timeInStatus(input: CalcInput): Promise<CalcResult> {
  const [found, [counted]] = await Promise.all([
    prisma.$queryRaw<{ key: string; total: number }[]>(timeInStatusSql(input)),
    prisma.$queryRaw<{ n: number }[]>(completedCountSql(input).total),
  ])
  const issues = Number(counted?.n ?? 0)
  if (issues === 0)
    throw new MetricUnavailableError(
      'metrics/nothing-to-measure',
      'No Issue finished in this period, so there is no time to measure.'
    )
  const only = input.filters['status-category']
  const averages = found
    .filter((row) => !only || row.key === only)
    .map((row) => ({ key: row.key, n: Math.round(Number(row.total) / issues) }))

  return {
    value: averages.reduce((total, row) => total + row.n, 0),
    series: null,
    breakdown: input.breakdown ? rows(averages, input.limit) : null,
  }
}

export async function calculateFlow(
  input: CalcInput,
  predicate: FlowPredicate
): Promise<CalcResult> {
  assertHistory(await earliestEventAt(input.tenantId), windowOf(input))

  switch (predicate) {
    case 'cycle-time':
    case 'lead-time':
      return durationMetric(input, predicate)
    case 'reopened':
      return reopenedMetric(input)
    case 'reopen-rate':
      return reopenRate(input)
    case 'scope-added':
      return scopeChange(input, 'added')
    case 'scope-removed':
      return scopeChange(input, 'removed')
    case 'time-in-status':
      return timeInStatus(input)
  }
}
