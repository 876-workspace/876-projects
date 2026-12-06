import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { and } from './datasets/issues.js'
import { executionScope, seriesFrom, thresholds } from './statistics.repository.js'
import type {
  CalcBreakdownRow,
  CalcGroupResult,
  CalcInput,
  CalcResult,
  MetricRunner,
} from './statistics.types.js'

type AiBreakdownSpec = {
  key: Prisma.Sql
  label: Prisma.Sql
  join: Prisma.Sql
}

const MODEL_KEY_EXPR = Prisma.sql`COALESCE(e.canonical_model_key, e.model_key)`
const EFFORT_EXPR = Prisma.sql`COALESCE(e.reasoning_canonical, lp.requested_effort)`

export const AI_METRIC_DIMENSIONS: Record<string, AiBreakdownSpec> = {
  model: {
    key: MODEL_KEY_EXPR,
    label: Prisma.sql`m.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_models m ON m.key = ${MODEL_KEY_EXPR}`,
  },
  'model-family': {
    key: Prisma.sql`e.model_family`,
    label: Prisma.sql`f.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_model_families f ON f.key = e.model_family`,
  },
  'model-developer': {
    key: Prisma.sql`e.model_developer_org_key`,
    label: Prisma.sql`o.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_organizations o ON o.key = e.model_developer_org_key`,
  },
  harness: {
    key: Prisma.sql`e.harness_key`,
    label: Prisma.sql`h.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_harnesses h ON h.key = e.harness_key`,
  },
  reasoning: {
    key: EFFORT_EXPR,
    label: EFFORT_EXPR,
    join: Prisma.empty,
  },
}

function aiExecutionFilterConditions(input: CalcInput): Prisma.Sql[] {
  return Object.entries(input.filters).map(([key, value]) => {
    const spec = AI_METRIC_DIMENSIONS[key]
    if (!spec) throw new Error(`Unknown filter "${key}".`)
    return value === 'unknown'
      ? Prisma.sql`${spec.key} IS NULL`
      : Prisma.sql`${spec.key} = ${value}`
  })
}

function aiExecutionBase(input: CalcInput, extraJoins: Prisma.Sql = Prisma.empty) {
  if (!input.window) throw new Error('A flow metric needs a window.')
  const conditions = [
    Prisma.sql`e.tenant_id = ${input.tenantId}`,
    ...executionScope(input.scope),
    ...(input.access
      ? [
          Prisma.sql`r.project_id = ANY(${[...input.access.projectIds]}::text[])`,
        ]
      : []),
    Prisma.sql`e.created_at >= ${input.window.from}::bigint AND e.created_at < ${input.window.to}::bigint`,
    ...aiExecutionFilterConditions(input),
  ]
  return Prisma.sql`
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = e.tenant_id
    LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = e.tenant_id
    ${extraJoins}
    WHERE ${and(conditions)}`
}

export function aiExecutionsMetricSql(input: CalcInput) {
  const created = Prisma.raw('e.created_at')
  const base = aiExecutionBase(input)
  return {
    total: Prisma.sql`SELECT count(*)::int AS n ${base}`,
    series: (spine: NonNullable<CalcInput['spine']>) =>
      Prisma.sql`SELECT width_bucket(${created}, ${thresholds(spine)}::bigint[])::int AS idx, count(*)::int AS n ${base} GROUP BY idx`,
    breakdown: (dimension: string) => {
      const spec = AI_METRIC_DIMENSIONS[dimension]
      if (!spec) throw new Error(`Unknown breakdown "${dimension}".`)
      const from = aiExecutionBase(input, spec.join)
      return Prisma.sql`
        SELECT COALESCE(${spec.key}, 'unknown') AS key,
          CASE WHEN ${spec.key} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(${spec.label}), ${spec.key}) END AS label,
          count(*)::int AS value
        ${from}
        GROUP BY ${spec.key}
        ORDER BY value DESC, key ASC
        LIMIT ${input.limit}`
    },
  }
}

export async function calculateAiExecutions(
  input: CalcInput
): Promise<CalcResult> {
  const sql = aiExecutionsMetricSql(input)
  const [counted, breakdown] = await Promise.all([
    input.spine && input.spine.length > 0
      ? prisma.$queryRaw<{ idx: number; n: number }[]>(sql.series(input.spine))
      : prisma.$queryRaw<{ n: number }[]>(sql.total),
    input.breakdown
      ? prisma.$queryRaw<{ key: string; label: string; value: number }[]>(
          sql.breakdown(input.breakdown)
        )
      : Promise.resolve(null),
  ])
  const series =
    input.spine && input.spine.length > 0
      ? seriesFrom(counted as { idx: number; n: number }[], input.spine.length)
      : null
  const total = series
    ? series.reduce((sum, n) => sum + n, 0)
    : Number((counted as { n: number }[])[0]?.n ?? 0)

  return {
    value: total,
    series,
    breakdown: breakdown
      ? breakdown.map((row) => ({
          key: row.key,
          label: row.label,
          value: Number(row.value),
        }))
      : null,
  }
}

const COST_MINOR_SQL = Prisma.sql`COALESCE(ROUND(SUM(COALESCE(u.reported_cost, u.calculated_cost)) * 100), 0)::bigint::text`
const COST_CURRENCY_SQL = Prisma.sql`COALESCE(u.reported_currency, u.calculated_currency, 'USD')`

export function aiCostMetricSql(input: CalcInput) {
  const created = Prisma.raw('e.created_at')
  const usageJoin = Prisma.sql`JOIN projects_execution_usage u ON u.execution_id = e.id AND u.tenant_id = e.tenant_id`
  const pricedFilter = Prisma.sql`(u.reported_cost IS NOT NULL OR u.calculated_cost IS NOT NULL)`

  const withPriced = (extraJoin: Prisma.Sql = Prisma.empty) => {
    if (!input.window) throw new Error('A flow metric needs a window.')
    const conditions = [
      Prisma.sql`e.tenant_id = ${input.tenantId}`,
      ...executionScope(input.scope),
      ...(input.access
        ? [
            Prisma.sql`r.project_id = ANY(${[...input.access.projectIds]}::text[])`,
          ]
        : []),
      Prisma.sql`e.created_at >= ${input.window.from}::bigint AND e.created_at < ${input.window.to}::bigint`,
      pricedFilter,
      ...aiExecutionFilterConditions(input),
    ]
    return Prisma.sql`
      FROM projects_executions e
      JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = e.tenant_id
      LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = e.tenant_id
      ${usageJoin}
      ${extraJoin}
      WHERE ${and(conditions)}`
  }

  return {
    totals: Prisma.sql`
      SELECT ${COST_CURRENCY_SQL} AS currency, ${COST_MINOR_SQL} AS value
      ${withPriced()}
      GROUP BY ${COST_CURRENCY_SQL}
      ORDER BY currency ASC`,
    series: (spine: NonNullable<CalcInput['spine']>) => Prisma.sql`
      SELECT ${COST_CURRENCY_SQL} AS currency,
        width_bucket(${created}, ${thresholds(spine)}::bigint[])::int AS idx,
        ${COST_MINOR_SQL} AS value
      ${withPriced()}
      GROUP BY ${COST_CURRENCY_SQL}, idx`,
    breakdown: (dimension: string) => {
      const spec = AI_METRIC_DIMENSIONS[dimension]
      if (!spec) throw new Error(`Unknown breakdown "${dimension}".`)
      return Prisma.sql`
        SELECT ${COST_CURRENCY_SQL} AS currency,
          COALESCE(${spec.key}, 'unknown') AS key,
          CASE WHEN ${spec.key} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(${spec.label}), ${spec.key}) END AS label,
          ${COST_MINOR_SQL} AS value
        ${withPriced(spec.join)}
        GROUP BY ${COST_CURRENCY_SQL}, ${spec.key}
        ORDER BY currency ASC, SUM(COALESCE(u.reported_cost, u.calculated_cost)) DESC, key ASC`
    },
  }
}

export async function calculateAiApiEquivalentCost(
  input: CalcInput
): Promise<CalcResult> {
  const sql = aiCostMetricSql(input)
  const hasSpine = Boolean(input.spine && input.spine.length > 0)
  const [totalsRows, seriesRows, breakdownRows] = await Promise.all([
    prisma.$queryRaw<{ currency: string; value: string }[]>(sql.totals),
    hasSpine
      ? prisma.$queryRaw<{ currency: string; idx: number; value: string }[]>(
          sql.series(input.spine!)
        )
      : Promise.resolve(null),
    input.breakdown
      ? prisma.$queryRaw<
          { currency: string; key: string; label: string; value: string }[]
        >(sql.breakdown(input.breakdown))
      : Promise.resolve(null),
  ])

  const currencies =
    totalsRows.length > 0 ? totalsRows.map((row) => row.currency) : ['USD']
  const totalByCurrency = new Map(
    totalsRows.map((row) => [row.currency, String(row.value)])
  )

  const groups: CalcGroupResult[] = currencies.map((currency) => {
    let series: string[] | null = null
    if (hasSpine) {
      series = Array.from({ length: input.spine!.length }, () => '0')
      for (const row of seriesRows ?? []) {
        if (row.currency !== currency) continue
        const pos = Number(row.idx) - 1
        if (pos >= 0 && pos < series.length) series[pos] = String(row.value)
      }
    }
    const breakdown: CalcBreakdownRow[] | null = input.breakdown
      ? (breakdownRows ?? [])
          .filter((row) => row.currency === currency)
          .slice(0, input.limit)
          .map((row) => ({
            key: row.key,
            label: row.label,
            value: String(row.value),
          }))
      : null

    return {
      currency,
      value: totalByCurrency.get(currency) ?? '0',
      series,
      breakdown,
    }
  })

  const first = groups[0]!
  return {
    currency: first.currency,
    value: first.value,
    series: first.series,
    breakdown: first.breakdown,
    groups,
  }
}

export const aiMetricRunners: Record<string, MetricRunner> = {
  'ai-executions': calculateAiExecutions,
  'ai-api-equivalent-cost': calculateAiApiEquivalentCost,
}
