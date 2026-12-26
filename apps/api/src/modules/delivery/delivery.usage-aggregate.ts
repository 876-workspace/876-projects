/**
 * Reads usage for any scope and grouping from the daily totals, and adds up in
 * SQL. The result is as large as the number of groups, not of requests.
 */
import {
  EXECUTION_ROLES,
  FAILED_EXECUTION_STATUSES,
  PRIVATE_ACCOUNT_GROUP,
  type ExecutionRole,
  type UsageStage,
  type UsageSummaryGroupBy,
} from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import type { UsageState } from './delivery.usage-completeness.js'
import { partOf, type UsageTotalsRow } from './delivery.usage-daily.js'
import {
  figuresOf,
  sumParts,
  type CurrencyAmounts,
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
  briefId?: string
  phaseId?: string
  /** Work on the Briefs of the plan, and everything in the plan's Runs. */
  planId?: string
  sessionId?: string
  role?: ExecutionRole
  runIds?: string[]
  /** Only what ran on this account. */
  accountId?: string
  /** False leaves out what the matching executions started; they count by default. */
  descendants?: boolean
}

/** The role as readers know it: `worker` is an older name of `implementer`. */
const ROLE = sql`CASE
  WHEN e.role = 'worker' THEN 'implementer'
  WHEN e.role = ANY(${[...EXECUTION_ROLES]}::text[]) THEN e.role
  ELSE 'unknown'
END`

/** Executions that match, before their descendants are added. */
function seedConditions(tenantId: string, scope: UsageScope): Sql[] {
  const { projectId, runId, issueId, goalId, planId } = scope
  const briefOf = (condition: Sql) => sql`EXISTS (
    SELECT 1 FROM projects_briefs b
    LEFT JOIN projects_plan_phases p
      ON p.tenant_id = b.tenant_id AND p.id = b.phase_id
    WHERE b.tenant_id = ${tenantId} AND b.id = e.brief_id AND ${condition}
  )`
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
    ...(scope.executionId ? [sql`e.id = ${scope.executionId}`] : []),
    ...(scope.briefId ? [sql`e.brief_id = ${scope.briefId}`] : []),
    ...(scope.phaseId ? [briefOf(sql`p.id = ${scope.phaseId}`)] : []),
    ...(planId
      ? [sql`(r.plan_id = ${planId} OR ${briefOf(sql`p.plan_id = ${planId}`)})`]
      : []),
    ...(scope.sessionId
      ? [sql`e.harness_session_id = ${scope.sessionId}`]
      : []),
    ...(scope.role ? [sql`${ROLE} = ${scope.role}`] : []),
    ...(scope.runIds ? [sql`e.run_id = ANY(${scope.runIds}::text[])`] : []),
  ]
}

/** The executions that match a scope themselves, without what they started. */
export async function matchingExecutions(
  tenantId: string,
  scope: UsageScope
): Promise<string[]> {
  const executions = executionsCte(tenantId, { ...scope, descendants: false })
  if (!executions) return []
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH ${executions} SELECT id FROM executions`
  return rows.map((row) => row.id)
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

/** Whether the viewer may not know the account of a daily row by name. */
function hiddenAccount(viewer: UsageMoneyViewer): Sql {
  if (viewer.all) return sql`false`
  return sql`EXISTS (
    SELECT 1 FROM projects_accounts a
    WHERE a.tenant_id = t.tenant_id AND a.id = t.account_id
      AND a.visibility <> 'organization'
      AND a.owner_user_id IS NOT NULL
      AND a.owner_user_id IS DISTINCT FROM ${viewer.userId}
  )`
}

type Grouping = {
  /** The key of a daily row `t`. */
  key: Sql
  /** The same key from the execution `e` and its Run `r`; null when only usage has it. */
  ofExecution: Sql | null
  /** The key of a daily row needs `e`, and what else is joined to it. */
  joins?: Sql[]
  /** Joins `w`, the Brief that an execution worked for. */
  byBrief?: true
}

const ofExecution = (key: Sql, ...joins: Sql[]): Grouping => ({
  key,
  ofExecution: key,
  joins,
})

const STAGES = sql`CASE
  WHEN e.status = ANY(${[...FAILED_EXECUTION_STATUSES]}::text[])
    THEN ${'failed' satisfies UsageStage}
  WHEN e.role IN ('orchestrator', 'researcher', 'planner')
    THEN ${'planning' satisfies UsageStage}
  WHEN e.role IN ('implementer', 'worker')
    THEN ${'implementation' satisfies UsageStage}
  WHEN e.role IN ('reviewer', 'verifier')
    THEN ${'review' satisfies UsageStage}
  ELSE ${'other' satisfies UsageStage}
END`

const USER_JOIN = sql`LEFT JOIN projects_harness_sessions h
  ON h.tenant_id = e.tenant_id AND h.id = e.harness_session_id`

const BRIEF_JOIN = sql`LEFT JOIN work_briefs w ON w.execution_id = e.id
  LEFT JOIN projects_briefs b ON b.tenant_id = e.tenant_id AND b.id = w.brief_id
  LEFT JOIN projects_plan_phases p
    ON p.tenant_id = b.tenant_id AND p.id = b.phase_id`

const byBrief = (key: Sql): Grouping => ({
  ...ofExecution(sql`COALESCE(${key}, 'none')`, BRIEF_JOIN),
  byBrief: true,
})

/** Groupings that the daily totals can answer; agents are only in the records. */
export type AggregateGroupBy = Exclude<UsageSummaryGroupBy, 'agent'>

function groupingOf(
  groupBy: AggregateGroupBy,
  viewer: UsageMoneyViewer
): Grouping {
  switch (groupBy) {
    case 'day':
      return { key: sql`t.day`, ofExecution: null }
    case 'model':
      return { key: sql`t.model_label`, ofExecution: null }
    case 'funding':
      return { key: sql`t.funding`, ofExecution: null }
    case 'account':
      return {
        key: sql`CASE
          WHEN t.account_id = '' THEN 'unknown'
          WHEN ${hiddenAccount(viewer)} THEN ${PRIVATE_ACCOUNT_GROUP}
          ELSE t.account_id
        END`,
        ofExecution: null,
      }
    case 'harness':
      return {
        key: sql`COALESCE(t.harness_key, 'unknown')`,
        ofExecution: sql`COALESCE(e.harness_key, 'unknown')`,
      }
    case 'project':
      return {
        key: sql`COALESCE(t.project_id, 'unknown')`,
        ofExecution: sql`r.project_id`,
      }
    case 'run':
      return {
        key: sql`COALESCE(t.run_id, 'unknown')`,
        ofExecution: sql`e.run_id`,
      }
    case 'execution':
      return { key: sql`t.execution_id`, ofExecution: sql`e.id` }
    case 'user':
      return ofExecution(sql`COALESCE(h.user_id, 'unknown')`, USER_JOIN)
    case 'reasoning':
      return ofExecution(sql`COALESCE(e.reasoning_canonical, 'unknown')`)
    case 'session':
      return ofExecution(sql`COALESCE(e.harness_session_id, 'none')`)
    case 'role':
      return ofExecution(ROLE)
    case 'stage':
      return ofExecution(STAGES)
    case 'brief':
      return byBrief(sql`b.id`)
    case 'phase':
      return byBrief(sql`p.id`)
    case 'plan':
      return byBrief(sql`p.plan_id`)
  }
}

/** The Brief of each execution, or that of the nearest ancestor that has one. */
function workBriefs(tenantId: string, hasScope: boolean): Sql {
  return sql`lineage AS (
      SELECT e.id AS execution_id, e.brief_id, e.parent_execution_id
      FROM projects_executions e
      WHERE e.tenant_id = ${tenantId}
      ${hasScope ? sql`AND e.id IN (SELECT id FROM executions)` : empty}
    UNION
      SELECT l.execution_id, parent.brief_id, parent.parent_execution_id
      FROM lineage l
      JOIN projects_executions parent
        ON parent.tenant_id = ${tenantId} AND parent.id = l.parent_execution_id
      WHERE l.brief_id IS NULL
    ),
    work_briefs AS (
      SELECT execution_id, brief_id FROM lineage WHERE brief_id IS NOT NULL
    ),`
}

const startOfDay = (day: string) =>
  BigInt(Date.parse(`${day}T00:00:00Z`) / 1000)

/**
 * The usage of a scope with the key of its group: `scoped` has the daily rows,
 * and `uncaptured` the executions that ran and have no usage at all. A key
 * that `limit` leaves out is null.
 */
function scopedCtes(
  tenantId: string,
  scope: UsageScope,
  grouping: Grouping,
  viewer: UsageMoneyViewer,
  limit?: number
): Sql {
  const { since, until, projectIds, accountId } = scope
  const executions = executionsCte(tenantId, scope)
  const { joins } = grouping
  const joinOf = joins?.length ? join(joins, ' ') : empty
  return sql`WITH RECURSIVE ${executions ? sql`${executions},` : empty}
    ${grouping.byBrief ? workBriefs(tenantId, executions !== null) : empty}
    keyed AS (
      SELECT t.*, ${grouping.key} AS group_key, ${hiddenPayment(viewer)} AS hidden
      FROM projects_usage_daily_totals t
      ${executions ? sql`JOIN executions s ON s.id = t.execution_id` : empty}
      ${
        joins
          ? sql`JOIN projects_executions e
              ON e.tenant_id = t.tenant_id AND e.id = t.execution_id
            ${joinOf}`
          : empty
      }
      WHERE t.tenant_id = ${tenantId}
      ${since ? sql`AND t.day >= ${since}` : empty}
      ${until ? sql`AND t.day <= ${until}` : empty}
      ${accountId ? sql`AND t.account_id = ${accountId}` : empty}
      ${projectIds ? sql`AND t.project_id = ANY(${projectIds}::text[])` : empty}
    ),
    keyed_uncaptured AS (
      SELECT e.id AS execution_id,
        ${grouping.ofExecution ?? sql`NULL::text`} AS group_key
      FROM projects_executions e
      JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
      ${executions ? sql`JOIN executions s ON s.id = e.id` : empty}
      ${joinOf}
      WHERE e.tenant_id = ${tenantId} AND e.started_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM projects_usage_daily_totals t
          WHERE t.tenant_id = e.tenant_id AND t.execution_id = e.id
        )
      ${since ? sql`AND e.started_at >= ${startOfDay(since)}` : empty}
      ${until ? sql`AND e.started_at < ${startOfDay(until) + 86_400n}` : empty}
      ${accountId ? sql`AND false` : empty}
      ${projectIds ? sql`AND r.project_id = ANY(${projectIds}::text[])` : empty}
    ),
    places AS (
      SELECT group_key, row_number() OVER (
        ORDER BY sum(api_value) DESC NULLS LAST, sum(tokens) DESC NULLS LAST, group_key
      ) AS place
      FROM (
          SELECT group_key, api_value, input_tokens + output_tokens AS tokens
          FROM keyed
        UNION ALL
          SELECT group_key, NULL, NULL FROM keyed_uncaptured
          WHERE group_key IS NOT NULL
      ) all_keys
      GROUP BY group_key
    ),
    scoped AS (
      SELECT k.*, places.place, ${shownKey(limit)} AS key
      FROM keyed k JOIN places USING (group_key)
    ),
    uncaptured AS (
      SELECT k.execution_id, places.place, ${shownKey(limit)} AS key
      FROM keyed_uncaptured k LEFT JOIN places USING (group_key)
    )`
}

const shownKey = (limit?: number) =>
  limit === undefined
    ? sql`group_key`
    : sql`CASE WHEN places.place <= ${limit} THEN group_key END`

const PLACES = sql`min(place)::integer AS first_place,
  max(place)::integer AS last_place`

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

/** The key is null for the groups that a limit left out. */
type Placed = { key: string | null; first_place: number; last_place: number }

type SumRow = Placed & {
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

type StateRow = Placed & {
  /** `group`, or `all` for the executions of every group. */
  part: string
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

/** Adds up each currency on its own. Undefined when there are not several. */
function currenciesOf(rows: readonly SumRow[]): CurrencyAmounts[] | undefined {
  const amounts = new Map<string, CurrencyAmounts>()
  const add = (
    currency: string | null,
    field: 'apiValue' | 'cash',
    amount: Prisma.Decimal | null
  ) => {
    if (currency === null || amount === null) return
    const sum = amounts.get(currency) ?? {
      currency,
      apiValue: null,
      cash: null,
    }
    sum[field] = sum[field]?.add(amount) ?? amount
    amounts.set(currency, sum)
  }
  for (const row of rows) {
    add(row.api_value_currency, 'apiValue', row.api_value)
    add(row.cash_currency, 'cash', row.cash)
  }
  return amounts.size > 1
    ? [...amounts.values()].sort((a, b) => a.currency.localeCompare(b.currency))
    : undefined
}

export type UsageGroup = {
  usage: UsagePart
  states: (UsageState & { executions: number })[]
  /** A payment that this viewer may not see is among them. */
  restricted: boolean
  /** The amounts of each currency, when there are several. */
  currencies?: CurrencyAmounts[]
}

export type AggregatedUsage = {
  total: UsageGroup
  /** By place: the largest API-price value first. */
  groups: Map<string, UsageGroup>
  /** What a limit left out, and how many groups that were. */
  rest: { groups: number; group: UsageGroup } | null
}

/** The usage of a scope, together and by group. */
export const aggregateUsage = (
  tenantId: string,
  scope: UsageScope,
  groupBy: AggregateGroupBy,
  viewer: UsageMoneyViewer,
  limit?: number
): Promise<AggregatedUsage> =>
  aggregate(tenantId, scope, groupingOf(groupBy, viewer), viewer, limit)

/**
 * The usage of each group by the keys of a second grouping. Keys that are not
 * among `shown` are together under null.
 */
export async function splitUsage(
  tenantId: string,
  scope: UsageScope,
  groupBy: AggregateGroupBy,
  splitBy: AggregateGroupBy,
  shown: string[],
  viewer: UsageMoneyViewer
): Promise<Map<string, Map<string | null, UsageGroup>>> {
  const [group, split] = [groupBy, splitBy].map((key) =>
    groupingOf(key, viewer)
  ) as [Grouping, Grouping]
  const pair = (groupKey: Sql, splitKey: Sql) => sql`jsonb_build_array(
    ${groupKey},
    CASE WHEN ${splitKey} = ANY(${shown}::text[]) THEN ${splitKey} END
  )::text`
  const joins = [...new Set([...(group.joins ?? []), ...(split.joins ?? [])])]
  const { groups } = await aggregate(
    tenantId,
    scope,
    {
      key: pair(group.key, split.key),
      ofExecution:
        group.ofExecution && split.ofExecution
          ? pair(group.ofExecution, split.ofExecution)
          : null,
      ...(group.joins || split.joins ? { joins } : {}),
      ...(group.byBrief || split.byBrief ? { byBrief: true } : {}),
    },
    viewer
  )
  const byGroup = new Map<string, Map<string | null, UsageGroup>>()
  for (const [key, usage] of groups) {
    const [groupKey, splitKey] = JSON.parse(key) as [string, string | null]
    const parts = byGroup.get(groupKey) ?? new Map()
    byGroup.set(groupKey, parts.set(splitKey, usage))
  }
  return byGroup
}

async function aggregate(
  tenantId: string,
  scope: UsageScope,
  grouping: Grouping,
  viewer: UsageMoneyViewer,
  limit?: number
): Promise<AggregatedUsage> {
  const ctes = scopedCtes(tenantId, scope, grouping, viewer, limit)
  const [sums, states] = await Promise.all([
    // Amounts of one currency and kind per row; `sumMoney` decides what adds up.
    prisma.$queryRaw<SumRow[]>`${ctes}
        SELECT key, api_value_currency, cash_currency, cash_state,
          missing_rates, bool_or(hidden) AS hidden, ${PLACES}, ${SUMS}
        FROM scoped
        GROUP BY 1, 2, 3, 4, 5`,
    // An execution whose usage was never added up is partial.
    prisma.$queryRaw<StateRow[]>`${ctes},
        members AS (
            SELECT 'group' AS part, key, execution_id, true AS captured,
              min(place) AS place
            FROM scoped GROUP BY key, execution_id
          UNION ALL
            SELECT 'group', key, execution_id, false, place FROM uncaptured
            WHERE place IS NOT NULL
          UNION ALL
            SELECT DISTINCT 'all', NULL, execution_id, true, 0 FROM scoped
          UNION ALL
            SELECT 'all', NULL, execution_id, false, 0 FROM uncaptured
        )
        SELECT m.part, m.key, ${PLACES},
          COALESCE(
            u.completeness,
            CASE WHEN m.captured THEN 'partial' ELSE 'unavailable' END
          ) AS completeness,
          COALESCE(u.incomplete_reasons, '{}') AS incomplete_reasons,
          count(*)::integer AS executions
        FROM members m
        LEFT JOIN projects_execution_usage u
          ON u.tenant_id = ${tenantId} AND u.execution_id = m.execution_id
        GROUP BY m.part, m.key, 5, 6`,
  ])

  const sumsOf = byKey(sums)
  const statesOf = byKey(states.filter((state) => state.part === 'group'))
  const group = (rows: SumRow[], stateRows: StateRow[]): UsageGroup => ({
    usage: sumParts(rows.map((row) => partOf(totalsRow(row)))),
    states: stateRows.map(
      (state) =>
        ({
          completeness: state.completeness,
          incompleteReasons: state.incomplete_reasons,
          executions: state.executions,
        }) as UsageGroup['states'][number]
    ),
    restricted: rows.some((row) => row.hidden),
    currencies: currenciesOf(rows),
  })
  const groupOf = (key: string | null) =>
    group(sumsOf.get(key) ?? [], statesOf.get(key) ?? [])
  const placed: Placed[] = [
    ...sums,
    ...states.filter((state) => state.part === 'group'),
  ].sort((a, b) => a.first_place - b.first_place)
  const restPlace = Math.max(
    0,
    ...placed.flatMap((row) => (row.key === null ? row.last_place : []))
  )
  return {
    total: group(
      sums,
      states.filter((state) => state.part === 'all')
    ),
    groups: new Map(
      placed.flatMap(({ key }) => (key === null ? [] : [[key, groupOf(key)]]))
    ),
    rest:
      limit !== undefined && restPlace > limit
        ? { groups: restPlace - limit, group: groupOf(null) }
        : null,
  }
}

export const groupFigures = ({
  usage,
  states,
  restricted,
  currencies,
}: UsageGroup) => figuresOf(usage, states, restricted, currencies)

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
  const viewer = { all: true, userId: null }
  const ctes = scopedCtes(tenantId, scope, groupingOf('day', viewer), viewer)
  return prisma.$queryRaw<SubscriptionWork[]>`${ctes}
    SELECT account_id AS "accountId", day, api_value_currency AS currency,
      sum(api_value) AS "apiValue"
    FROM scoped
    WHERE funding = 'subscription' AND account_id <> '' AND api_value IS NOT NULL
    GROUP BY account_id, day, api_value_currency`
}
