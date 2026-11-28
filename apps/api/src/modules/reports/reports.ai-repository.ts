import type {
  AiDeliveryOverview,
  AiDeliveryUsageReport,
  AiDeliveryUsageRow,
  AiDeliveryRetryRow,
  AiOrchestrationReport,
  AiDeliveryResultReport,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { AiDeliveryReportQuery } from './reports.schemas.js'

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
  query: AiDeliveryReportQuery,
  readableProjectIds?: string[]
) {
  const project = projectFilterSql(query.projectId, readableProjectIds)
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
  query: AiDeliveryReportQuery,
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
const usageColumns: Record<AiUsageDimension, Prisma.Sql> = {
  model: Prisma.sql`e.model_key`,
  'canonical-model': Prisma.sql`e.canonical_model_key`,
  'reported-model': Prisma.sql`COALESCE(e.raw_model_identifier, e.model_key)`,
  'model-family': Prisma.sql`e.model_family`,
  'model-developer': Prisma.sql`e.model_developer_org_key`,
  'model-provider': Prisma.sql`e.model_provider_key`,
  'gateway-provider': Prisma.sql`e.gateway_provider_key`,
  'harness-organization': Prisma.sql`e.harness_org_key`,
  developer: Prisma.sql`e.model_developer_org_key`,
  provider: Prisma.sql`e.model_provider_key`,
  harness: Prisma.sql`e.harness_key`,
  controller: Prisma.sql`e.controller_harness_key`,
  route: Prisma.sql`e.route_key`,
  reasoning: Prisma.sql`e.reasoning_canonical`,
}

export function buildAiUsageQuery(
  tenantId: string,
  query: AiDeliveryReportQuery,
  dimension: AiUsageDimension,
  orchestratorsOnly = false,
  readableProjectIds?: string[]
) {
  const key = usageColumns[dimension]
  if (!key) throw new Error('Unsupported AI usage dimension')
  const project = projectFilterSql(query.projectId, readableProjectIds)
  return Prisma.sql`
    SELECT COALESCE(${key}, 'unknown') AS key,
      COALESCE(${key}, 'unknown') AS label,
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
      count(DISTINCT r.issue_id)::integer AS "distinctIssues"
    FROM projects_executions e
    JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
    LEFT JOIN LATERAL (
      SELECT count(*) AS final_count FROM projects_execution_reports p
      WHERE p.tenant_id = ${tenantId} AND p.execution_id = e.id AND p.status = 'final'
    ) reports ON true
    WHERE e.tenant_id = ${tenantId} ${project}
      AND e.created_at >= ${BigInt(query.from)} AND e.created_at < ${BigInt(query.to)}
      ${orchestratorsOnly ? Prisma.sql`AND e.role = 'orchestrator'` : Prisma.empty}
    GROUP BY ${key}
    ORDER BY executions DESC, key ASC
  `
}

export function retrieveAiUsage(
  tenantId: string,
  query: AiDeliveryReportQuery,
  dimension: AiUsageDimension,
  orchestratorsOnly = false,
  readableProjectIds?: string[]
) {
  return prisma.$queryRaw<AiDeliveryUsageRow[]>(
    buildAiUsageQuery(
      tenantId,
      query,
      dimension,
      orchestratorsOnly,
      readableProjectIds
    )
  )
}

export function buildAiRetryQuery(
  tenantId: string,
  query: AiDeliveryReportQuery,
  readableProjectIds?: string[]
) {
  const project = projectFilterSql(query.projectId, readableProjectIds)
  return Prisma.sql`
    WITH attempts AS (
      SELECT e.*,
        CASE WHEN e.brief_id IS NULL THEN 1
          ELSE row_number() OVER (PARTITION BY e.brief_id ORDER BY e.created_at, e.id) END AS attempt
      FROM projects_executions e
      JOIN projects_runs r ON r.id = e.run_id AND r.tenant_id = ${tenantId}
      WHERE e.tenant_id = ${tenantId} ${project}
    )
    SELECT model_key AS "modelKey", harness_key AS "harnessKey",
      count(*)::integer AS executions,
      count(*) FILTER (WHERE attempt > 1)::integer AS "retryExecutions",
      count(*) FILTER (WHERE status = 'quota-exhausted')::integer AS "quotaExhausted",
      count(*) FILTER (WHERE status = 'failed')::integer AS failed,
      count(*) FILTER (WHERE status = 'killed')::integer AS killed
    FROM attempts
    WHERE created_at >= ${BigInt(query.from)} AND created_at < ${BigInt(query.to)}
    GROUP BY model_key, harness_key
    ORDER BY executions DESC, model_key ASC NULLS LAST, harness_key ASC NULLS LAST
  `
}

export function retrieveAiRetries(
  tenantId: string,
  query: AiDeliveryReportQuery,
  readableProjectIds?: string[]
) {
  return prisma.$queryRaw<AiDeliveryRetryRow[]>(
    buildAiRetryQuery(tenantId, query, readableProjectIds)
  )
}

export function buildAiOrchestrationQuery(
  tenantId: string,
  query: AiDeliveryReportQuery,
  readableProjectIds?: string[]
) {
  const project = projectFilterSql(query.projectId, readableProjectIds)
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
  query: AiDeliveryReportQuery,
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
  query: AiDeliveryReportQuery,
  subject: 'executions' | 'reports',
  readableProjectIds?: string[]
) {
  const reports = subject === 'reports'
  const project = projectFilterSql(query.projectId, readableProjectIds)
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
  query: AiDeliveryReportQuery,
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
