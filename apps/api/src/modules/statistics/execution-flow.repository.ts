import { FAILED_EXECUTION_STATUSES } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { and } from './datasets/issues.js'
import {
  executionScope,
  rows,
  seriesFrom,
  thresholds,
} from './statistics.repository.js'
import {
  MetricUnavailableError,
  type CalcInput,
  type CalcResult,
} from './statistics.types.js'

export type ExecutionFlowPredicate =
  | 'queue-wait'
  | 'outcomes'
  | 'success-rate'
  | 'per-issue'
  | 'missing-report'

type Spine = NonNullable<CalcInput['spine']>
type FlowSql = {
  total: Prisma.Sql
  series: (spine: Spine) => Prisma.Sql
  breakdown?: (dimension: string) => Prisma.Sql
}

/** Finished with a result that counts toward the success rate. Canceled is not here. */
const SUCCESS_RATE_STATUSES = ['completed', ...FAILED_EXECUTION_STATUSES]

/** The recovery reports 876 writes when a worker ends without one. */
const SYNTHETIC_REPORT = Prisma.raw(
  `(rep.kind = 'recovery' OR rep.source_ref LIKE 'daemon:recovery:%' OR rep.source_ref LIKE 'server:recovery:%')`
)

function base(input: CalcInput): Prisma.Sql[] {
  return [
    Prisma.sql`e.tenant_id = ${input.tenantId}`,
    ...executionScope(input.scope),
    ...(input.access
      ? [
          Prisma.sql`r.project_id = ANY(${[...input.access.projectIds]}::text[])`,
        ]
      : []),
  ]
}

function inWindow(input: CalcInput, column: Prisma.Sql): Prisma.Sql {
  if (!input.window) throw new Error('A flow metric needs a window.')
  return Prisma.sql`${column} >= ${input.window.from}::bigint AND ${column} < ${input.window.to}::bigint`
}

const FROM = Prisma.sql`
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = e.tenant_id`

const median = (duration: Prisma.Sql) =>
  Prisma.sql`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${duration})`

/** The SQL behind each execution flow metric, readable without a database. */
export function executionFlowSql(
  input: CalcInput,
  predicate: ExecutionFlowPredicate
): FlowSql {
  const started = Prisma.raw('e.started_at')
  const finished = Prisma.raw('e.finished_at')
  const created = Prisma.raw('e.created_at')

  switch (predicate) {
    case 'queue-wait': {
      const from = Prisma.sql`${FROM} WHERE ${and([
        ...base(input),
        Prisma.sql`e.started_at IS NOT NULL AND e.started_at >= e.created_at`,
        inWindow(input, started),
      ])}`
      const wait = Prisma.raw('(e.started_at - e.created_at)')
      return {
        total: Prisma.sql`SELECT count(*)::int AS n, ${median(wait)}::float AS p50 ${from}`,
        series: (spine: Spine) =>
          Prisma.sql`SELECT width_bucket(${started}, ${thresholds(spine)}::bigint[])::int AS idx, ${median(wait)}::float AS p50 ${from} GROUP BY idx`,
      }
    }
    case 'outcomes':
    case 'success-rate': {
      const statuses =
        predicate === 'success-rate' ? SUCCESS_RATE_STATUSES : null
      const where = and([
        ...base(input),
        Prisma.sql`e.finished_at IS NOT NULL`,
        inWindow(input, finished),
        ...(statuses ? [Prisma.sql`e.status = ANY(${statuses}::text[])`] : []),
        ...Object.entries(input.filters).map(([key, value]) => {
          if (key !== 'status' || predicate !== 'outcomes')
            throw new Error(`Unknown filter "${key}".`)
          return Prisma.sql`e.status = ${value}`
        }),
      ])
      const from = Prisma.sql`${FROM} WHERE ${where}`
      return {
        total: Prisma.sql`SELECT count(*)::int AS n, count(*) FILTER (WHERE e.status = 'completed')::int AS ok ${from}`,
        series: (spine: Spine) =>
          Prisma.sql`SELECT width_bucket(${finished}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n, count(*) FILTER (WHERE e.status = 'completed')::int AS ok ${from} GROUP BY idx`,
        breakdown: (dimension: string) => {
          if (dimension !== 'status')
            throw new Error(`Unknown breakdown "${dimension}".`)
          return Prisma.sql`SELECT e.status AS key, count(*)::int AS n ${from} GROUP BY e.status`
        },
      }
    }
    case 'per-issue': {
      const from = Prisma.sql`${FROM} WHERE ${and([
        ...base(input),
        inWindow(input, created),
      ])}`
      const issue = Prisma.raw('COALESCE(e.assigned_issue_id, r.issue_id)')
      return {
        total: Prisma.sql`SELECT count(*)::int AS n, count(DISTINCT ${issue})::int AS issues ${from}`,
        series: (spine: Spine) =>
          Prisma.sql`SELECT width_bucket(${created}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n, count(DISTINCT ${issue})::int AS issues ${from} GROUP BY idx`,
      }
    }
    case 'missing-report': {
      const from = Prisma.sql`${FROM} WHERE ${and([
        ...base(input),
        Prisma.sql`e.finished_at IS NOT NULL`,
        Prisma.sql`e.status = ANY(${SUCCESS_RATE_STATUSES}::text[])`,
        inWindow(input, finished),
        Prisma.sql`EXISTS (SELECT 1 FROM projects_execution_reports rep WHERE rep.tenant_id = e.tenant_id AND rep.execution_id = e.id AND ${SYNTHETIC_REPORT})`,
        Prisma.sql`NOT EXISTS (SELECT 1 FROM projects_execution_reports rep WHERE rep.tenant_id = e.tenant_id AND rep.execution_id = e.id AND NOT ${SYNTHETIC_REPORT})`,
      ])}`
      return {
        total: Prisma.sql`SELECT count(*)::int AS n ${from}`,
        series: (spine: Spine) =>
          Prisma.sql`SELECT width_bucket(${finished}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n ${from} GROUP BY idx`,
      }
    }
  }
}

type Counted = { idx: number; n: number; ok?: number; issues?: number }

/** Basis points of `part` in `whole`, from totals. */
export const basisPoints = (part: number, whole: number) =>
  Math.round((part / whole) * 10_000)

/** Attempts per Issue in hundredths, from totals. */
export const hundredths = (attempts: number, issues: number) =>
  Math.round((attempts / issues) * 100)

function spineOf(input: CalcInput): Spine | null {
  return input.spine && input.spine.length > 0 ? input.spine : null
}

function seriesOf(
  found: readonly Counted[],
  length: number,
  value: (row: Counted) => number | null
): (number | null)[] {
  const byBucket = new Map(found.map((row) => [Number(row.idx) - 1, row]))
  return Array.from({ length }, (_, index) => {
    const row = byBucket.get(index)
    return row ? value(row) : null
  })
}

const nothing = (message: string) =>
  new MetricUnavailableError('metrics/nothing-to-measure', message)

export async function calculateExecutionFlow(
  input: CalcInput,
  predicate: ExecutionFlowPredicate
): Promise<CalcResult> {
  const sql = executionFlowSql(input, predicate)
  const spine = spineOf(input)

  if (predicate === 'queue-wait') {
    const [[total], series] = await Promise.all([
      prisma.$queryRaw<{ n: number; p50: number | null }[]>(sql.total),
      spine
        ? prisma.$queryRaw<{ idx: number; p50: number | null }[]>(
            sql.series(spine)
          )
        : Promise.resolve(null),
    ])
    if (!total || Number(total.n) === 0 || total.p50 === null)
      throw nothing('No agent session started in this period.')
    const byBucket = new Map((series ?? []).map((r) => [Number(r.idx) - 1, r]))
    return {
      value: Math.round(Number(total.p50)),
      series: spine
        ? Array.from({ length: spine.length }, (_, index) => {
            const found = byBucket.get(index)
            return found?.p50 === null || found === undefined
              ? null
              : Math.round(Number(found.p50))
          })
        : null,
      breakdown: null,
    }
  }

  const [[total], series, breakdown] = await Promise.all([
    prisma.$queryRaw<Counted[]>(sql.total),
    spine ? prisma.$queryRaw<Counted[]>(sql.series(spine)) : null,
    input.breakdown && sql.breakdown
      ? prisma.$queryRaw<{ key: string; n: number }[]>(
          sql.breakdown(input.breakdown)
        )
      : null,
  ])
  const n = Number(total?.n ?? 0)

  if (predicate === 'success-rate') {
    if (n === 0)
      throw nothing('No agent session finished in this period.')
    return {
      value: basisPoints(Number(total!.ok ?? 0), n),
      series:
        spine && series
          ? seriesOf(series, spine.length, (row) =>
              Number(row.n) === 0
                ? null
                : basisPoints(Number(row.ok ?? 0), Number(row.n))
            )
          : null,
      breakdown: null,
    }
  }

  if (predicate === 'per-issue') {
    const issues = Number(total?.issues ?? 0)
    if (issues === 0)
      throw nothing('No Issue had an agent session in this period.')
    return {
      value: hundredths(n, issues),
      series:
        spine && series
          ? seriesOf(series, spine.length, (row) =>
              Number(row.issues ?? 0) === 0
                ? null
                : hundredths(Number(row.n), Number(row.issues))
            )
          : null,
      breakdown: null,
    }
  }

  const counted = spine && series ? seriesFrom(series, spine.length) : null
  return {
    value: counted ? counted.reduce((sum, count) => sum + count, 0) : n,
    series: counted,
    breakdown: breakdown ? rows(breakdown, input.limit) : null,
  }
}
