import type {
  AiDeliveryOverview,
  AiDeliveryUsageReport,
  AiDeliveryUsageRow,
  AiOrchestrationReport,
  AiDeliveryResultReport,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { NO_MONEY_VIEWER, type UsageMoneyViewer } from '../delivery/index.js'

/** A half-open [from, to) period, optionally scoped by Project, Run creator, or AI catalog tree filters. */
export type AiReportFilter = {
  from: number
  to: number
  projectId?: string
  userId?: string
  developer?: string
  family?: string
  model?: string
  effort?: string
}

/** The Run conditions of a filter and the caller's read limit, aliased `r`. */
function runFilterSql(query: AiReportFilter, readableProjectIds?: string[]) {
  const creator = query.userId
    ? Prisma.sql`AND r.created_by_user_id = ${query.userId}`
    : Prisma.empty
  return Prisma.sql`${projectFilterSql(query.projectId, readableProjectIds)} ${creator}`
}

function projectFilterSql(
  queryProjectId: string | undefined,
  readableProjectIds?: string[]
) {
  if (queryProjectId) {
    if (readableProjectIds && !readableProjectIds.includes(queryProjectId)) {
      return Prisma.sql`AND 1 = 0`
    }
    return Prisma.sql`AND r.project_id = ${queryProjectId}`
  }
  if (readableProjectIds !== undefined) {
    return readableProjectIds.length === 0
      ? Prisma.sql`AND 1 = 0`
      : Prisma.sql`AND r.project_id = ANY(${readableProjectIds}::text[])`
  }
  return Prisma.empty
}

// Each entity is counted by its own creation/submission period; its current
// status is observed at query time. Run dates do not suppress later executions.
export function buildAiOverviewQuery(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const project = runFilterSql(query, readableProjectIds)
  return Prisma.sql`
    WITH runs AS (
      SELECT r.* FROM projects_runs r
      WHERE r.tenant_id = ${tenantId} ${project}
    ), executions AS (
      SELECT e.*, r.issue_id, r.project_id
      FROM projects_executions e
      JOIN runs r ON r.id = e.run_id
      WHERE e.tenant_id = ${tenantId}
        AND e.created_at >= ${BigInt(query.from)} AND e.created_at < ${BigInt(query.to)}
    ), reports AS (
      SELECT p.* FROM projects_execution_reports p
      JOIN projects_executions e ON e.id = p.execution_id AND e.tenant_id = ${tenantId}
      JOIN runs r ON r.id = e.run_id
      WHERE p.tenant_id = ${tenantId}
        AND p.submitted_at >= ${BigInt(query.from)} AND p.submitted_at < ${BigInt(query.to)}
    ), checks AS (
      SELECT v.* FROM projects_verifications v JOIN runs r ON r.id = v.run_id
      WHERE v.tenant_id = ${tenantId}
        AND v.created_at >= ${BigInt(query.from)} AND v.created_at < ${BigInt(query.to)}
    )
    SELECT
      (SELECT count(*)::integer FROM runs WHERE created_at >= ${BigInt(query.from)} AND created_at < ${BigInt(query.to)}) AS runs,
      (SELECT count(*)::integer FROM runs r WHERE r.created_at >= ${BigInt(query.from)} AND r.created_at < ${BigInt(query.to)}
        AND (r.strategy = 'delegated' OR (r.strategy = 'mixed' AND EXISTS (
          SELECT 1 FROM projects_executions e WHERE e.tenant_id = ${tenantId} AND e.run_id = r.id AND e.parent_execution_id IS NOT NULL
        )))) AS "orchestratedRuns",
      (SELECT count(*)::integer FROM executions) AS executions,
      (SELECT count(*)::integer FROM executions WHERE status = 'completed') AS "completedExecutions",
      (SELECT count(*)::integer FROM executions WHERE status = 'failed') AS "failedExecutions",
      (SELECT count(*)::integer FROM reports) AS reports,
      (SELECT count(*)::integer FROM reports WHERE status = 'final') AS "finalReports",
      (SELECT count(*)::integer FROM executions e WHERE e.status IN ('completed', 'failed') AND NOT EXISTS (
        SELECT 1 FROM projects_execution_reports p WHERE p.tenant_id = ${tenantId} AND p.execution_id = e.id AND p.status = 'final'
      )) AS "executionsMissingFinalReport",
      (SELECT count(*)::integer FROM checks WHERE status = 'passed') AS "verificationPassed",
      (SELECT count(*)::integer FROM checks WHERE status = 'failed') AS "verificationFailed",
      (SELECT count(DISTINCT project_id)::integer FROM executions) AS "distinctProjects",
      (SELECT count(DISTINCT issue_id)::integer FROM executions) AS "distinctIssues"
  `
}

export async function retrieveAiOverview(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const rows = await prisma.$queryRaw<AiDeliveryOverview['totals'][]>(
    buildAiOverviewQuery(tenantId, query, readableProjectIds)
  )
  const totals = rows[0]
  if (!totals) throw new Error('AI overview aggregate returned no row')
  return totals
}

export type AiUsageDimension = AiDeliveryUsageReport['dimension']

type UsageDimensionSpec = {
  key: Prisma.Sql
  label: Prisma.Sql
  join: Prisma.Sql
  usesFamilyRoots?: boolean
  tracksRequestedEffort?: boolean
}

const EFFECTIVE_OR_REQUESTED_EFFORT = Prisma.sql`COALESCE(e.reasoning_canonical, lp.requested_effort)`
const CANONICAL_OR_MODEL_KEY = Prisma.sql`COALESCE(e.canonical_model_key, e.model_key)`

const usageColumns: Record<AiUsageDimension, UsageDimensionSpec> = {
  model: {
    key: Prisma.sql`e.model_key`,
    label: Prisma.sql`m.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_models m ON m.key = e.model_key`,
  },
  'canonical-model': {
    key: Prisma.sql`e.canonical_model_key`,
    label: Prisma.sql`m.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_models m ON m.key = e.canonical_model_key`,
  },
  'reported-model': {
    key: Prisma.sql`COALESCE(e.raw_model_identifier, e.model_key)`,
    label: Prisma.sql`m.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_models m ON m.key = COALESCE(e.raw_model_identifier, e.model_key)`,
  },
  'model-family': {
    key: Prisma.sql`e.model_family`,
    label: Prisma.sql`f.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_model_families f ON f.key = e.model_family`,
  },
  'model-family-root': {
    key: Prisma.sql`COALESCE(ft.root_key, e.model_family)`,
    label: Prisma.sql`rf.name`,
    join: Prisma.sql`LEFT JOIN family_top ft ON ft.leaf_key = e.model_family LEFT JOIN projects_ai_model_families rf ON rf.key = COALESCE(ft.root_key, e.model_family)`,
    usesFamilyRoots: true,
  },
  'model-developer': {
    key: Prisma.sql`e.model_developer_org_key`,
    label: Prisma.sql`o.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_organizations o ON o.key = e.model_developer_org_key`,
  },
  'model-provider': {
    key: Prisma.sql`e.model_provider_key`,
    label: Prisma.sql`p.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_providers p ON p.key = e.model_provider_key`,
  },
  'gateway-provider': {
    key: Prisma.sql`e.gateway_provider_key`,
    label: Prisma.sql`gp.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_providers gp ON gp.key = e.gateway_provider_key`,
  },
  'harness-organization': {
    key: Prisma.sql`e.harness_org_key`,
    label: Prisma.sql`ho.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_organizations ho ON ho.key = e.harness_org_key`,
  },
  harness: {
    key: Prisma.sql`e.harness_key`,
    label: Prisma.sql`h.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_harnesses h ON h.key = e.harness_key`,
  },
  controller: {
    key: Prisma.sql`e.controller_harness_key`,
    label: Prisma.sql`ch.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_harnesses ch ON ch.key = e.controller_harness_key`,
  },
  route: {
    key: Prisma.sql`e.route_key`,
    label: Prisma.sql`rt.name`,
    join: Prisma.sql`LEFT JOIN projects_ai_routes rt ON rt.key = e.route_key`,
  },
  reasoning: {
    key: EFFECTIVE_OR_REQUESTED_EFFORT,
    label: EFFECTIVE_OR_REQUESTED_EFFORT,
    join: Prisma.empty,
    tracksRequestedEffort: true,
  },
  'model-effort': {
    key: Prisma.sql`CASE
      WHEN ${CANONICAL_OR_MODEL_KEY} IS NULL AND ${EFFECTIVE_OR_REQUESTED_EFFORT} IS NULL THEN NULL
      ELSE COALESCE(${CANONICAL_OR_MODEL_KEY}, 'unknown') || ' · ' || COALESCE(${EFFECTIVE_OR_REQUESTED_EFFORT}, 'unknown')
    END`,
    label: Prisma.sql`CASE
      WHEN ${CANONICAL_OR_MODEL_KEY} IS NULL AND ${EFFECTIVE_OR_REQUESTED_EFFORT} IS NULL THEN NULL
      ELSE COALESCE(m.name, ${CANONICAL_OR_MODEL_KEY}, 'Unknown') || ' · ' || COALESCE(${EFFECTIVE_OR_REQUESTED_EFFORT}, 'Unknown')
    END`,
    join: Prisma.sql`LEFT JOIN projects_ai_models m ON m.key = ${CANONICAL_OR_MODEL_KEY}`,
    tracksRequestedEffort: true,
  },
}

const FAMILY_ROOTS_CTE = Prisma.sql`family_roots AS (
  SELECT f.key AS leaf_key, f.key AS root_key, f.parent_key, ARRAY[f.key]::text[] AS visited
  FROM projects_ai_model_families f
  UNION ALL
  SELECT fr.leaf_key, p.key AS root_key, p.parent_key, fr.visited || p.key
  FROM family_roots fr
  JOIN projects_ai_model_families p ON p.key = fr.parent_key
  WHERE NOT (p.key = ANY(fr.visited))
),
family_top AS (
  SELECT leaf_key, root_key
  FROM family_roots
  WHERE parent_key IS NULL
)`

function familyDescendantsCte(family: string): Prisma.Sql {
  return Prisma.sql`family_descendants AS (
    SELECT ${family}::text AS key, ARRAY[${family}::text]::text[] AS visited
    UNION ALL
    SELECT f.key, fd.visited || f.key
    FROM projects_ai_model_families f
    JOIN family_descendants fd ON f.parent_key = fd.key
    WHERE NOT (f.key = ANY(fd.visited))
  )`
}

function executionTreeFilterSql(query: AiReportFilter): Prisma.Sql {
  const clauses: Prisma.Sql[] = []
  if (query.developer) {
    clauses.push(
      query.developer === 'unknown'
        ? Prisma.sql`AND e.model_developer_org_key IS NULL`
        : Prisma.sql`AND e.model_developer_org_key = ${query.developer}`
    )
  }
  if (query.family) {
    clauses.push(
      query.family === 'unknown'
        ? Prisma.sql`AND e.model_family IS NULL`
        : Prisma.sql`AND e.model_family IN (SELECT key FROM family_descendants)`
    )
  }
  if (query.model) {
    clauses.push(
      query.model === 'unknown'
        ? Prisma.sql`AND e.canonical_model_key IS NULL AND e.model_key IS NULL`
        : Prisma.sql`AND (e.canonical_model_key = ${query.model} OR e.model_key = ${query.model})`
    )
  }
  if (query.effort) {
    clauses.push(
      query.effort === 'unknown'
        ? Prisma.sql`AND ${EFFECTIVE_OR_REQUESTED_EFFORT} IS NULL`
        : Prisma.sql`AND ${EFFECTIVE_OR_REQUESTED_EFFORT} = ${query.effort}`
    )
  }
  return clauses.length > 0 ? Prisma.join(clauses, ' ') : Prisma.empty
}

/**
 * The API-price value and, separately, what was paid. Amounts in several
 * currencies are not added. A payment that is partly hidden is hidden whole.
 */
function usageMoneyColumns(restricted: Prisma.Sql) {
  const known = Prisma.sql`FILTER (WHERE u.cash_state <> 'unknown')`
  return Prisma.sql`
      CASE WHEN count(DISTINCT u.api_value_currency) = 1
        THEN trim_scale(sum(u.api_value))::text END AS "apiValue",
      CASE WHEN count(DISTINCT u.api_value_currency) = 1
        THEN max(u.api_value_currency) END AS currency,
      COALESCE(sum(u.unpriced_requests), 0)::integer AS "unpricedRequests",
      CASE WHEN ${restricted} OR count(DISTINCT u.cash_currency) > 1
          OR COALESCE(bool_or(u.cash_state = 'mixed' AND u.cash IS NULL), false)
        THEN NULL ELSE trim_scale(sum(u.cash) ${known})::text END AS cash,
      CASE WHEN NOT ${restricted} AND count(DISTINCT u.cash_currency) = 1
        THEN max(u.cash_currency) END AS "cashCurrency",
      CASE
        WHEN ${restricted} OR count(*) ${known} = 0 THEN 'unknown'
        WHEN bool_or(u.cash_state = 'mixed')
          OR count(DISTINCT u.cash_currency) > 1
          OR (bool_or(u.cash_state = 'billed') AND bool_or(u.cash_state = 'estimated'))
          THEN 'mixed'
        WHEN bool_or(u.cash_state = 'billed') THEN 'billed'
        WHEN bool_or(u.cash_state = 'estimated') THEN 'estimated'
        ELSE 'none'
      END AS "cashState",
      COALESCE(sum(u.unknown_funding_requests), 0)::integer AS "unknownFundingRequests",
      ${restricted} AS restricted`
}

/** The rule of `hiddenPayment` of the usage summary, for each execution. */
function hiddenPaymentJoin(tenantId: string, userId: string | null) {
  return Prisma.sql`LEFT JOIN LATERAL (
      SELECT bool_or(CASE
        WHEN t.account_id = '' THEN t.funding NOT IN ('unknown', 'local')
        ELSE NOT COALESCE(a.owner_user_id = ${userId}, false)
      END) AS hidden
      FROM projects_usage_daily_totals t
      LEFT JOIN projects_accounts a ON a.tenant_id = t.tenant_id AND a.id = t.account_id
      WHERE t.tenant_id = ${tenantId} AND t.execution_id = e.id
    ) payment ON true`
}

export function buildAiUsageQuery(
  tenantId: string,
  query: AiReportFilter,
  dimension: AiUsageDimension,
  orchestratorsOnly = false,
  readableProjectIds?: string[],
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER
) {
  const spec = usageColumns[dimension]
  if (!spec) throw new Error('Unsupported AI usage dimension')
  const project = runFilterSql(query, readableProjectIds)
  const treeFilter = executionTreeFilterSql(query)
  const ctes: Prisma.Sql[] = []
  if (spec.usesFamilyRoots) ctes.push(FAMILY_ROOTS_CTE)
  if (query.family && query.family !== 'unknown') {
    ctes.push(familyDescendantsCte(query.family))
  }
  const withClause =
    ctes.length > 0
      ? Prisma.sql`WITH RECURSIVE ${Prisma.join(ctes, ', ')}`
      : Prisma.empty
  const requestedExpr = spec.tracksRequestedEffort
    ? Prisma.sql`(count(*) FILTER (WHERE e.reasoning_canonical IS NOT NULL) = 0 AND count(*) FILTER (WHERE lp.requested_effort IS NOT NULL) > 0)`
    : Prisma.sql`false`
  return Prisma.sql`
    ${withClause}
    SELECT COALESCE(${spec.key}, 'unknown') AS key,
      CASE WHEN ${spec.key} IS NULL THEN 'Unknown' ELSE COALESCE(MAX(${spec.label}), ${spec.key}) END AS label,
      ${requestedExpr} AS requested,
      count(*)::integer AS executions,
      count(*) FILTER (WHERE e.role = 'orchestrator')::integer AS orchestrator,
      count(*) FILTER (WHERE e.role = 'implementer')::integer AS implementer,
      count(*) FILTER (WHERE e.role = 'reviewer')::integer AS reviewer,
      count(*) FILTER (WHERE e.role = 'researcher')::integer AS researcher,
      count(*) FILTER (WHERE e.role = 'verifier')::integer AS verifier,
      count(*) FILTER (WHERE e.status = 'completed')::integer AS completed,
      count(*) FILTER (WHERE e.status = 'failed')::integer AS failed,
      COALESCE(sum(reports.final_count), 0)::integer AS "finalReports",
      avg(CASE WHEN e.started_at IS NOT NULL AND e.finished_at >= e.started_at
        THEN (e.finished_at - e.started_at) * 1000 END)::double precision AS "averageDurationMs",
      count(DISTINCT e.run_id)::integer AS "distinctRuns",
      count(DISTINCT r.issue_id)::integer AS "distinctIssues",
      sum(u.input_tokens)::double precision AS "inputTokens",
      sum(u.cached_input_tokens)::double precision AS "cachedInputTokens",
      sum(u.output_tokens)::double precision AS "outputTokens",
      sum(u.reasoning_tokens)::double precision AS "reasoningTokens",
      ${usageMoneyColumns(viewer.all ? Prisma.sql`false` : Prisma.sql`COALESCE(bool_or(payment.hidden), false)`)}
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
    LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = ${tenantId}
    LEFT JOIN projects_execution_usage u ON u.execution_id = e.id AND u.tenant_id = ${tenantId}
    ${viewer.all ? Prisma.empty : hiddenPaymentJoin(tenantId, viewer.userId)}
    ${spec.join}
    LEFT JOIN LATERAL (
      SELECT count(*) AS final_count FROM projects_execution_reports p
      WHERE p.tenant_id = ${tenantId} AND p.execution_id = e.id AND p.status = 'final'
    ) reports ON true
    WHERE e.tenant_id = ${tenantId} ${project} ${treeFilter}
      AND e.created_at >= ${BigInt(query.from)} AND e.created_at < ${BigInt(query.to)}
      ${orchestratorsOnly ? Prisma.sql`AND e.role = 'orchestrator'` : Prisma.empty}
    GROUP BY ${spec.key}
    ORDER BY executions DESC, key ASC
  `
}

export function retrieveAiUsage(
  tenantId: string,
  query: AiReportFilter,
  dimension: AiUsageDimension,
  orchestratorsOnly = false,
  readableProjectIds?: string[],
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER
) {
  return prisma.$queryRaw<AiDeliveryUsageRow[]>(
    buildAiUsageQuery(
      tenantId,
      query,
      dimension,
      orchestratorsOnly,
      readableProjectIds,
      viewer
    )
  )
}

export type AiRetryRow = {
  issueId: string
  identifier: string
  title: string
  projectId: string
  executions: number
  retries: number
  quotaExhausted: number
  failed: number
  killed: number
}

/** Issues with more than one Execution in the period. */
export function buildAiRetryQuery(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const project = runFilterSql(query, readableProjectIds)
  return Prisma.sql`
    WITH attempts AS (
      SELECT e.status, e.created_at, r.issue_id, r.project_id,
        CASE WHEN e.brief_id IS NULL THEN 1
          ELSE row_number() OVER (PARTITION BY e.brief_id ORDER BY e.created_at, e.id) END AS attempt
      FROM projects_executions e
      JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
      WHERE e.tenant_id = ${tenantId} ${project}
    )
    SELECT a.issue_id AS "issueId", i.identifier, i.title, i.project_id AS "projectId",
      count(*)::integer AS executions,
      count(*) FILTER (WHERE a.attempt > 1)::integer AS retries,
      count(*) FILTER (WHERE a.status = 'quota-exhausted')::integer AS "quotaExhausted",
      count(*) FILTER (WHERE a.status = 'failed')::integer AS failed,
      count(*) FILTER (WHERE a.status = 'killed')::integer AS killed
    FROM attempts a
    JOIN projects_issues i ON i.id = a.issue_id AND i.tenant_id = ${tenantId}
    WHERE a.created_at >= ${BigInt(query.from)} AND a.created_at < ${BigInt(query.to)}
      AND i.deleted_at IS NULL AND i.archived_at IS NULL
    GROUP BY a.issue_id, i.identifier, i.title, i.project_id
    HAVING count(*) > 1
    ORDER BY executions DESC, i.identifier ASC
  `
}

export function retrieveAiRetries(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  return prisma.$queryRaw<AiRetryRow[]>(
    buildAiRetryQuery(tenantId, query, readableProjectIds)
  )
}

export type AiExecutionRow = {
  id: string
  createdAt: bigint | number
  status: string
  role: string
  modelKey: string | null
  harnessKey: string | null
  routeKey: string | null
  projectId: string
  identifier: string | null
  runId: string
  startedAt: bigint | number | null
  finishedAt: bigint | number | null
  accepted: boolean
  reportResult: string | null
}

export function buildAiExecutionListQuery(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const project = runFilterSql(query, readableProjectIds)
  const treeFilter = executionTreeFilterSql(query)
  const withClause =
    query.family && query.family !== 'unknown'
      ? Prisma.sql`WITH RECURSIVE ${familyDescendantsCte(query.family)}`
      : Prisma.empty
  return Prisma.sql`
    ${withClause}
    SELECT e.id, e.created_at AS "createdAt", e.status, e.role,
      e.model_key AS "modelKey", e.harness_key AS "harnessKey", e.route_key AS "routeKey",
      r.project_id AS "projectId", i.identifier, e.run_id AS "runId",
      e.started_at AS "startedAt", e.finished_at AS "finishedAt", e.accepted,
      e.report_result AS "reportResult"
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
    LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = ${tenantId}
    LEFT JOIN projects_issues i ON i.id = r.issue_id AND i.tenant_id = ${tenantId}
    WHERE e.tenant_id = ${tenantId} ${project} ${treeFilter}
      AND e.created_at >= ${BigInt(query.from)} AND e.created_at < ${BigInt(query.to)}
    ORDER BY e.created_at DESC, e.id
  `
}

export function listAiExecutions(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  return prisma.$queryRaw<AiExecutionRow[]>(
    buildAiExecutionListQuery(tenantId, query, readableProjectIds)
  )
}

export function buildAiOrchestrationQuery(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const project = runFilterSql(query, readableProjectIds)
  return Prisma.sql`
    WITH orchestrators AS (
      SELECT e.id, e.run_id, (
        SELECT count(*) FROM projects_executions child
        WHERE child.tenant_id = ${tenantId} AND child.run_id = e.run_id AND child.parent_execution_id = e.id
      ) AS children
      FROM projects_executions e
      JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
      WHERE e.tenant_id = ${tenantId} AND e.role = 'orchestrator' ${project}
        AND e.created_at >= ${BigInt(query.from)} AND e.created_at < ${BigInt(query.to)}
    )
    SELECT count(*)::integer AS executions, count(DISTINCT run_id)::integer AS runs,
      COALESCE(sum(children), 0)::integer AS "childExecutions",
      COALESCE(avg(children), 0)::double precision AS "averageChildrenPerOrchestrator"
    FROM orchestrators
  `
}

export async function retrieveAiOrchestration(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const rows = await prisma.$queryRaw<AiOrchestrationReport['totals'][]>(
    buildAiOrchestrationQuery(tenantId, query, readableProjectIds)
  )
  const totals = rows[0]
  if (!totals) throw new Error('AI orchestration aggregate returned no row')
  return totals
}

export function buildAiGoalQuery(
  tenantId: string,
  query: AiReportFilter,
  subject: 'executions' | 'reports',
  readableProjectIds?: string[]
) {
  const reports = subject === 'reports'
  const project = runFilterSql(query, readableProjectIds)
  const reportJoin = reports
    ? Prisma.sql`JOIN projects_execution_reports p ON p.execution_id = e.id AND p.tenant_id = ${tenantId}`
    : Prisma.empty
  const timestamp = reports
    ? Prisma.sql`p.submitted_at`
    : Prisma.sql`e.created_at`
  const status = reports ? Prisma.sql`NULL::text` : Prisma.sql`e.status`
  const result = reports ? Prisma.sql`p.result` : Prisma.sql`NULL::text`
  return Prisma.sql`
    SELECT e.model_key AS "modelKey", e.harness_key AS "harnessKey", e.route_key AS "routeKey",
      e.role, ${status} AS status, ${result} AS result, e.accepted, count(*)::integer AS count
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
    ${reportJoin}
    WHERE e.tenant_id = ${tenantId} ${project}
      AND ${timestamp} >= ${BigInt(query.from)} AND ${timestamp} < ${BigInt(query.to)}
    GROUP BY e.model_key, e.harness_key, e.route_key, e.role, ${reports ? Prisma.sql`p.result` : Prisma.sql`e.status`}, e.accepted
    ORDER BY count DESC, e.model_key ASC NULLS LAST, e.harness_key ASC NULLS LAST,
      e.route_key ASC NULLS LAST, e.role, ${reports ? Prisma.sql`p.result` : Prisma.sql`e.status`} ASC NULLS LAST, e.accepted
  `
}

export async function retrieveAiResults(
  tenantId: string,
  query: AiReportFilter,
  readableProjectIds?: string[]
) {
  const [executions, reports] = await Promise.all([
    prisma.$queryRaw<AiDeliveryResultReport['executions']>(
      buildAiGoalQuery(tenantId, query, 'executions', readableProjectIds)
    ),
    prisma.$queryRaw<AiDeliveryResultReport['reports']>(
      buildAiGoalQuery(tenantId, query, 'reports', readableProjectIds)
    ),
  ])
  return { executions, reports }
}
