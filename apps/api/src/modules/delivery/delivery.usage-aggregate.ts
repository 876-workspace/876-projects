/**
 * Reads usage for any scope and grouping from the daily totals, and adds up in
 * SQL. The result is as large as the number of groups, not of requests.
 */
import type { UsageSummaryGroupBy } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import type { UsageState } from './delivery.usage-completeness.js'
import { partOf, type UsageTotalsRow } from './delivery.usage-daily.js'
import {
  figuresOf,
  sumParts,
  type UsagePart,
} from './delivery.usage-figures.js'

type Sql = Prisma.Sql
const { sql, join, empty } = Prisma

/** Which usage counts. Several conditions together mean all of them. */
export type UsageScope = {
  /** UTC days, both included. Without them, everything. */
  since?: string
  until?: string
  /** Projects that the viewer may read; nothing of another one is counted. */
  projectIds?: string[]
  projectId?: string
  runId?: string
  issueId?: string
  goalId?: string
  executionId?: string
  runIds?: string[]
  /** False leaves out what the matching executions started; they count by default. */
  descendants?: boolean
}

/** Executions that match, before their descendants are added. */
function seedConditions(tenantId: string, scope: UsageScope): Sql[] {
  const { projectId, runId, issueId, goalId, executionId } = scope
  return [
    ...(projectId ? [sql`r.project_id = ${projectId}`] : []),
    ...(runId ? [sql`e.run_id = ${runId}`] : []),
    ...(issueId
      ? [sql`(e.assigned_issue_id = ${issueId} OR r.issue_id = ${issueId})`]
      : []),
    ...(goalId
      ? [
          sql`EXISTS (
            SELECT 1 FROM projects_issues i
            WHERE i.tenant_id = ${tenantId}
              AND i.id IN (r.issue_id, e.assigned_issue_id)
              AND i.goal_id = ${goalId}
          )`,
        ]
      : []),
    ...(executionId ? [sql`e.id = ${executionId}`] : []),
    ...(scope.runIds ? [sql`e.run_id = ANY(${scope.runIds}::text[])`] : []),
  ]
}

/** The executions of a scope as a CTE; null when the scope names no work. */
function executionsCte(tenantId: string, scope: UsageScope): Sql | null {
  const conditions = seedConditions(tenantId, scope)
  if (conditions.length === 0) return null
  const matching = sql`SELECT e.id
      FROM projects_executions e
      JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
      WHERE e.tenant_id = ${tenantId} AND ${join(conditions, ' AND ')}`
  if (scope.descendants === false) return sql`executions AS (${matching})`
  // UNION counts an execution once, and ends a loop of parents.
  return sql`executions AS (
      ${matching}
    UNION
      SELECT child.id
      FROM projects_executions child
      JOIN executions parent ON child.parent_execution_id = parent.id
      WHERE child.tenant_id = ${tenantId}
    )`
}

/** Whether the viewer may not see what was paid for a daily row. */
function hiddenPayment(viewer: UsageMoneyViewer): Sql {
  if (viewer.all) return sql`false`
  // A charge without an account has no owner to show it to.
  return sql`CASE
    WHEN t.account_id = '' THEN t.funding NOT IN ('unknown', 'local')
    ELSE NOT COALESCE((
      SELECT a.owner_user_id = ${viewer.userId}
      FROM projects_accounts a
      WHERE a.tenant_id = t.tenant_id AND a.id = t.account_id
    ), false)
  END`
}

const EXECUTION_JOIN = sql`JOIN projects_executions e
  ON e.tenant_id = t.tenant_id AND e.id = t.execution_id`

const GROUP_KEYS: Record<UsageSummaryGroupBy, { key: Sql; from?: Sql }> = {
  day: { key: sql`t.day` },
  model: { key: sql`t.model_label` },
  harness: { key: sql`COALESCE(t.harness_key, 'unknown')` },
  project: { key: sql`COALESCE(t.project_id, 'unknown')` },
  run: { key: sql`COALESCE(t.run_id, 'unknown')` },
  execution: { key: sql`t.execution_id` },
  user: {
    key: sql`COALESCE(h.user_id, 'unknown')`,
    from: sql`${EXECUTION_JOIN}
      LEFT JOIN projects_harness_sessions h
        ON h.tenant_id = e.tenant_id AND h.id = e.harness_session_id`,
  },
  reasoning: {
    key: sql`COALESCE(e.reasoning_canonical, 'unknown')`,
    from: EXECUTION_JOIN,
  },
}

/** The daily rows of a scope, with the key of their group, as `scoped`. */
function scopedCtes(
  tenantId: string,
  scope: UsageScope,
  groupBy: UsageSummaryGroupBy,
  viewer: UsageMoneyViewer
): Sql {
  const { since, until, projectIds } = scope
  const executions = executionsCte(tenantId, scope)
  const { key, from = empty } = GROUP_KEYS[groupBy]
  return sql`WITH RECURSIVE ${executions ? sql`${executions},` : empty}
    scoped AS (
      SELECT t.*, ${key} AS key, ${hiddenPayment(viewer)} AS hidden
      FROM projects_usage_daily_totals t
      ${executions ? sql`JOIN executions s ON s.id = t.execution_id` : empty}
      ${from}
      WHERE t.tenant_id = ${tenantId}
      ${since ? sql`AND t.day >= ${since}` : empty}
      ${until ? sql`AND t.day <= ${until}` : empty}
      ${projectIds ? sql`AND t.project_id = ANY(${projectIds}::text[])` : empty}
    )`
}

const SUMS = join(
  [
    ...[
      'input_tokens',
      'cached_input_tokens',
      'cache_write_5m_tokens',
      'cache_write_1h_tokens',
      'output_tokens',
      'reasoning_tokens',
      'web_search_requests',
    ].map((column) => Prisma.raw(`sum(${column})::bigint AS "${column}"`)),
    ...['api_value', 'cache_savings', 'cash', 'billed_cash'].map((column) =>
      Prisma.raw(`sum(${column}) AS "${column}"`)
    ),
    ...['requests', 'unpriced_requests', 'unknown_funding_requests'].map(
      (column) => Prisma.raw(`sum(${column})::integer AS "${column}"`)
    ),
  ],
  ', '
)

type SumRow = {
  key: string
  hidden: boolean
  requests: number
  input_tokens: bigint | null
  cached_input_tokens: bigint | null
  cache_write_5m_tokens: bigint | null
  cache_write_1h_tokens: bigint | null
  output_tokens: bigint | null
  reasoning_tokens: bigint | null
  web_search_requests: bigint | null
  api_value: Prisma.Decimal | null
  api_value_currency: string | null
  cache_savings: Prisma.Decimal | null
  cash: Prisma.Decimal | null
  cash_currency: string | null
  cash_state: string
  billed_cash: Prisma.Decimal | null
  unpriced_requests: number
  unknown_funding_requests: number
  missing_rates: string[]
}

const totalsRow = (row: SumRow): UsageTotalsRow => ({
  requests: row.requests,
  inputTokens: row.input_tokens,
  cachedInputTokens: row.cached_input_tokens,
  cacheWrite5mTokens: row.cache_write_5m_tokens,
  cacheWrite1hTokens: row.cache_write_1h_tokens,
  outputTokens: row.output_tokens,
  reasoningTokens: row.reasoning_tokens,
  webSearchRequests: row.web_search_requests,
  apiValue: row.api_value,
  apiValueCurrency: row.api_value_currency,
  cacheSavings: row.cache_savings,
  cash: row.cash,
  cashCurrency: row.cash_currency,
  cashState: row.cash_state,
  billedCash: row.billed_cash,
  unpricedRequests: row.unpriced_requests,
  unknownFundingRequests: row.unknown_funding_requests,
  missingRates: row.missing_rates,
})

type StateRow = {
  key: string | null
  completeness: string
  incomplete_reasons: string[]
  executions: number
}

function byKey<T extends { key: string | null }>(
  rows: readonly T[]
): Map<T['key'], T[]> {
  const groups = new Map<T['key'], T[]>()
  for (const row of rows) {
    const group = groups.get(row.key)
    if (group) group.push(row)
    else groups.set(row.key, [row])
  }
  return groups
}

export type UsageGroup = {
  usage: UsagePart
  states: (UsageState & { executions: number })[]
  /** A payment that this viewer may not see is among them. */
  restricted: boolean
}

/** The usage of a scope, together and by group. */
export async function aggregateUsage(
  tenantId: string,
  scope: UsageScope,
  groupBy: UsageSummaryGroupBy,
  viewer: UsageMoneyViewer
): Promise<{ total: UsageGroup; groups: Map<string, UsageGroup> }> {
  const ctes = scopedCtes(tenantId, scope, groupBy, viewer)
  const [sums, states] = await Promise.all([
    // Amounts of one currency and kind per row; `sumMoney` decides what adds up.
    prisma.$queryRaw<SumRow[]>`${ctes}
      SELECT key, api_value_currency, cash_currency, cash_state,
        missing_rates, bool_or(hidden) AS hidden, ${SUMS}
      FROM scoped
      GROUP BY 1, 2, 3, 4, 5`,
    // An execution whose usage was never added up is partial.
    prisma.$queryRaw<StateRow[]>`${ctes},
      members AS (
        SELECT key, execution_id FROM scoped
        GROUP BY GROUPING SETS ((key, execution_id), (execution_id))
      )
      SELECT m.key,
        COALESCE(u.completeness, 'partial') AS completeness,
        COALESCE(u.incomplete_reasons, '{}') AS incomplete_reasons,
        count(*)::integer AS executions
      FROM members m
      LEFT JOIN projects_execution_usage u
        ON u.tenant_id = ${tenantId} AND u.execution_id = m.execution_id
      GROUP BY 1, 2, 3`,
  ])

  const statesOf = byKey(states)
  const group = (key: string | null, rows: SumRow[]): UsageGroup => ({
    usage: sumParts(rows.map((row) => partOf(totalsRow(row)))),
    states: (statesOf.get(key) ?? []).map(
      (state) =>
        ({
          completeness: state.completeness,
          incompleteReasons: state.incomplete_reasons,
          executions: state.executions,
        }) as UsageGroup['states'][number]
    ),
    restricted: rows.some((row) => row.hidden),
  })
  return {
    total: group(null, sums),
    groups: new Map(
      [...byKey(sums)].map(([key, rows]) => [key, group(key, rows)])
    ),
  }
}

export const groupFigures = ({ usage, states, restricted }: UsageGroup) =>
  figuresOf(usage, states, restricted)

/** What subscriptions paid for in a scope, by account and day. */
export type SubscriptionWork = {
  accountId: string
  day: string
  apiValue: Prisma.Decimal
  currency: string
}

export async function subscriptionWork(
  tenantId: string,
  scope: UsageScope
): Promise<SubscriptionWork[]> {
  const ctes = scopedCtes(tenantId, scope, 'day', { all: true, userId: null })
  return prisma.$queryRaw<SubscriptionWork[]>`${ctes}
    SELECT account_id AS "accountId", day, api_value_currency AS currency,
      sum(api_value) AS "apiValue"
    FROM scoped
    WHERE funding = 'subscription' AND account_id <> '' AND api_value IS NOT NULL
    GROUP BY account_id, day, api_value_currency`
}
