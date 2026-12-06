import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { AI_METRIC_DIMENSIONS } from './ai-metric-runners.js'

/** A half-open period in Unix seconds. */
export type PlatformWindow = { from: number; to: number }

export type PlatformBreakdownRow = {
  key: string
  label: string
  value: string
}

export type PlatformGroupResult = {
  currency: string | null
  value: string
  breakdown: PlatformBreakdownRow[] | null
}

const count = async (sql: Prisma.Sql): Promise<number> => {
  const [row] = await prisma.$queryRaw<{ n: number }[]>(sql)
  return Number(row?.n ?? 0)
}

const between = (column: Prisma.Sql, window: PlatformWindow) =>
  Prisma.sql`${column} >= ${window.from}::bigint AND ${column} < ${window.to}::bigint`

/** Issues created in the window, across every organization; deleted and archived Issues are never counted. */
export const countIssuesCreated = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_issues i
      WHERE i.deleted_at IS NULL AND i.archived_at IS NULL
        AND ${between(Prisma.raw('i.created_at'), window)}`
  )

/** Projects that are planned or active and not archived, across every organization. */
export const countActiveProjects = () =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_projects p
      WHERE p.archived_at IS NULL AND p.status = ANY(${['planned', 'active']}::text[])`
  )

/** Executions created in the window. */
export const countExecutionsRecorded = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_executions e
      WHERE ${between(Prisma.raw('e.created_at'), window)}`
  )

/** Organizations with an Issue event or an Execution in the window. */
export const countActiveOrganizations = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM (
      SELECT ev.tenant_id FROM projects_issue_events ev
        WHERE ${between(Prisma.raw('ev.created_at'), window)}
      UNION
      SELECT e.tenant_id FROM projects_executions e
        WHERE ${between(Prisma.raw('e.created_at'), window)}
    ) active`
  )

/** People with at least one Issue event in the window; agent and system actors are not people. */
export const countActiveUsers = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(DISTINCT ev.actor_user_id)::int AS n FROM projects_issue_events ev
      WHERE ev.actor_user_id IS NOT NULL AND ev.actor_type = 'user'
        AND ${between(Prisma.raw('ev.created_at'), window)}`
  )

/* ------------------------ Platform AI aggregates (D14) ------------------------ */
// Every query below aggregates across tenants without ever projecting
// tenant_id or organization_id into any result row.

export function buildPlatformAiExecutionsSql(
  window: PlatformWindow,
  breakdown: string | null,
  limit: number
) {
  const total = Prisma.sql`
    SELECT count(*)::int AS n
    FROM projects_executions e
    WHERE ${between(Prisma.raw('e.created_at'), window)}`

  if (!breakdown) return { total, breakdown: null }
  const spec = AI_METRIC_DIMENSIONS[breakdown]
  if (!spec) throw new Error(`Unknown breakdown "${breakdown}".`)

  const breakdownSql = Prisma.sql`
    SELECT COALESCE(${spec.key}, 'unknown') AS key,
      CASE WHEN ${spec.key} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(${spec.label}), ${spec.key}) END AS label,
      count(*)::int AS value
    FROM projects_executions e
    LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = e.tenant_id
    ${spec.join}
    WHERE ${between(Prisma.raw('e.created_at'), window)}
    GROUP BY ${spec.key}
    ORDER BY value DESC, key ASC
    LIMIT ${limit}`

  return { total, breakdown: breakdownSql }
}

export async function queryPlatformAiExecutions(
  window: PlatformWindow,
  breakdown: string | null,
  limit: number
): Promise<PlatformGroupResult[]> {
  const sql = buildPlatformAiExecutionsSql(window, breakdown, limit)
  const [totalValue, breakdownRows] = await Promise.all([
    count(sql.total),
    sql.breakdown
      ? prisma.$queryRaw<{ key: string; label: string; value: number }[]>(
          sql.breakdown
        )
      : Promise.resolve(null),
  ])
  return [
    {
      currency: null,
      value: String(totalValue),
      breakdown: breakdownRows
        ? breakdownRows.map((row) => ({
            key: row.key,
            label: row.label,
            value: String(row.value),
          }))
        : null,
    },
  ]
}

export function buildPlatformAiOrganizationsByModelSql(
  window: PlatformWindow,
  breakdown: string | null,
  limit: number
) {
  const cappedLimit = Math.min(Math.max(1, limit), 50)
  const modelKey = Prisma.sql`COALESCE(e.canonical_model_key, e.model_key)`
  const total = Prisma.sql`
    SELECT count(DISTINCT e.tenant_id)::int AS n
    FROM projects_executions e
    WHERE ${between(Prisma.raw('e.created_at'), window)}`

  if (!breakdown) return { total, breakdown: null }
  if (breakdown !== 'model') throw new Error(`Unknown breakdown "${breakdown}".`)

  const breakdownSql = Prisma.sql`
    SELECT COALESCE(${modelKey}, 'unknown') AS key,
      CASE WHEN ${modelKey} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(m.name), ${modelKey}) END AS label,
      count(DISTINCT e.tenant_id)::int AS value
    FROM projects_executions e
    LEFT JOIN projects_ai_models m ON m.key = ${modelKey}
    WHERE ${between(Prisma.raw('e.created_at'), window)}
    GROUP BY ${modelKey}
    ORDER BY value DESC, key ASC
    LIMIT ${cappedLimit}`

  return { total, breakdown: breakdownSql }
}

export async function queryPlatformAiOrganizationsByModel(
  window: PlatformWindow,
  breakdown: string | null,
  limit = 50
): Promise<PlatformGroupResult[]> {
  const sql = buildPlatformAiOrganizationsByModelSql(window, breakdown, limit)
  const [totalValue, breakdownRows] = await Promise.all([
    count(sql.total),
    sql.breakdown
      ? prisma.$queryRaw<{ key: string; label: string; value: number }[]>(
          sql.breakdown
        )
      : Promise.resolve(null),
  ])
  return [
    {
      currency: null,
      value: String(totalValue),
      breakdown: breakdownRows
        ? breakdownRows.map((row) => ({
            key: row.key,
            label: row.label,
            value: String(row.value),
          }))
        : null,
    },
  ]
}

const PLATFORM_COST_MINOR_SQL = Prisma.sql`COALESCE(ROUND(SUM(COALESCE(u.reported_cost, u.calculated_cost)) * 100), 0)::bigint::text`
const PLATFORM_COST_CURRENCY_SQL = Prisma.sql`COALESCE(u.reported_currency, u.calculated_currency, 'USD')`

export function buildPlatformAiCostSql(
  window: PlatformWindow,
  breakdown: string | null
) {
  const priced = Prisma.sql`(u.reported_cost IS NOT NULL OR u.calculated_cost IS NOT NULL)`
  const totals = Prisma.sql`
    SELECT ${PLATFORM_COST_CURRENCY_SQL} AS currency,
      ${PLATFORM_COST_MINOR_SQL} AS value
    FROM projects_executions e
    JOIN projects_execution_usage u ON u.execution_id = e.id AND u.tenant_id = e.tenant_id
    WHERE ${between(Prisma.raw('e.created_at'), window)} AND ${priced}
    GROUP BY ${PLATFORM_COST_CURRENCY_SQL}
    ORDER BY currency ASC`

  if (!breakdown) return { totals, breakdown: null }
  const spec = AI_METRIC_DIMENSIONS[breakdown]
  if (!spec) throw new Error(`Unknown breakdown "${breakdown}".`)

  const breakdownSql = Prisma.sql`
    SELECT ${PLATFORM_COST_CURRENCY_SQL} AS currency,
      COALESCE(${spec.key}, 'unknown') AS key,
      CASE WHEN ${spec.key} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(${spec.label}), ${spec.key}) END AS label,
      ${PLATFORM_COST_MINOR_SQL} AS value
    FROM projects_executions e
    JOIN projects_execution_usage u ON u.execution_id = e.id AND u.tenant_id = e.tenant_id
    ${spec.join}
    WHERE ${between(Prisma.raw('e.created_at'), window)} AND ${priced}
    GROUP BY ${PLATFORM_COST_CURRENCY_SQL}, ${spec.key}
    ORDER BY currency ASC, SUM(COALESCE(u.reported_cost, u.calculated_cost)) DESC, key ASC`

  return { totals, breakdown: breakdownSql }
}

export async function queryPlatformAiApiEquivalentCost(
  window: PlatformWindow,
  breakdown: string | null,
  limit: number
): Promise<PlatformGroupResult[]> {
  const sql = buildPlatformAiCostSql(window, breakdown)
  const [totalRows, breakdownRows] = await Promise.all([
    prisma.$queryRaw<{ currency: string; value: string }[]>(sql.totals),
    sql.breakdown
      ? prisma.$queryRaw<
          { currency: string; key: string; label: string; value: string }[]
        >(sql.breakdown)
      : Promise.resolve(null),
  ])

  const currencies =
    totalRows.length > 0 ? totalRows.map((row) => row.currency) : ['USD']
  const totalByCurrency = new Map(
    totalRows.map((row) => [row.currency, String(row.value)])
  )

  return currencies.map((currency) => ({
    currency,
    value: totalByCurrency.get(currency) ?? '0',
    breakdown: breakdownRows
      ? breakdownRows
          .filter((row) => row.currency === currency)
          .slice(0, limit)
          .map((row) => ({
            key: row.key,
            label: row.label,
            value: String(row.value),
          }))
      : null,
  }))
}
