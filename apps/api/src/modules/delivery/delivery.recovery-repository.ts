import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { SETTLED_TASK_STATUSES } from './delivery.completion.js'

export function listLifecycleOrganizations() {
  return prisma.run.findMany({
    distinct: ['tenantId'],
    select: { tenant: { select: { organizationId: true } } },
  })
}

export function listFinalizationSnapshots(tenantId: string, after?: string) {
  return prisma.deliveryEvent.findMany({
    where: {
      tenantId,
      eventType: 'delivery.finalized',
      ...(after ? { id: { gt: after } } : {}),
    },
    orderBy: { id: 'asc' },
    take: 100,
    select: { id: true, metadata: true },
  })
}

export function listInterruptionCandidates(
  timestamp: number,
  limit: number,
  after?: { id: string; createdAt: bigint }
) {
  return prisma.run.findMany({
    where: {
      status: { notIn: ['completed', 'failed', 'canceled'] },
      createdAt: { lte: BigInt(timestamp - 86400) },
      ...(after
        ? {
            OR: [
              { createdAt: { gt: after.createdAt } },
              { createdAt: after.createdAt, id: { gt: after.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: {
      id: true,
      createdAt: true,
      tenantId: true,
      tenant: { select: { organizationId: true } },
    },
  })
}

export async function lifecycleDiagnostics(
  tenantId: string,
  timestamp: number
) {
  const rows = await prisma.$queryRaw<
    {
      terminalRunWithRunningRoot: bigint
      successfulRunWithOpenIssue: bigint
      completedIssueWithActiveRun: bigint
      successfulRunWithUnresolvedTasks: bigint
      successfulRunWithUnresolvedVerification: bigint
      terminalRunWithOpenSteps: bigint
      nonterminalRunWithoutRuntime: bigint
      nonterminalRunBeyondInterruptionTtl: bigint
    }[]
  >(Prisma.sql`
    WITH facts AS (
      SELECT r.*, w.category,
        r.status IN ('completed', 'failed', 'canceled') AS terminal,
        EXISTS (SELECT 1 FROM projects_executions e
          WHERE e.tenant_id = r.tenant_id AND e.run_id = r.id AND e.status = 'running'
            AND e.last_server_activity_at BETWEEN ${timestamp - 120} AND ${timestamp}) AS live,
        EXISTS (SELECT 1 FROM projects_executions e WHERE e.tenant_id = r.tenant_id AND e.run_id = r.id
          AND e.parent_execution_id IS NULL AND e.status = 'running') AS running_root,
        EXISTS (SELECT 1 FROM projects_run_task_attempts a JOIN projects_run_tasks t ON t.id = a.task_id AND t.tenant_id = a.tenant_id
          WHERE a.tenant_id = r.tenant_id AND a.run_id = r.id AND COALESCE(t.task_class, 'work') <> 'system'
            AND (a.status NOT IN (${Prisma.join(SETTLED_TASK_STATUSES)})
              OR (a.status = 'skipped' AND t.task_class = 'correction'))
            AND NOT EXISTS (SELECT 1 FROM projects_run_task_attempts newer WHERE newer.tenant_id = a.tenant_id
              AND newer.run_id = a.run_id AND newer.task_id = a.task_id AND newer.attempt_number > a.attempt_number)) AS open_tasks,
        EXISTS (SELECT 1 FROM projects_verifications v WHERE v.tenant_id = r.tenant_id AND v.run_id = r.id
          AND v.status NOT IN ('passed', 'waived')
          AND v.evidence_provenance IS DISTINCT FROM 'external') AS open_checks,
        EXISTS (SELECT 1 FROM projects_run_steps s WHERE s.tenant_id = r.tenant_id AND s.run_id = r.id
          AND s.status NOT IN ('completed', 'canceled', 'skipped', 'failed', 'blocked')) AS open_steps
      FROM projects_runs r JOIN projects_issues i ON i.id = r.issue_id AND i.tenant_id = r.tenant_id
      LEFT JOIN projects_workflow_states w ON w.id = i.workflow_state_id AND w.tenant_id = i.tenant_id
      WHERE r.tenant_id = ${tenantId}
    ) SELECT
      COUNT(*) FILTER (WHERE terminal AND running_root) AS "terminalRunWithRunningRoot",
      COUNT(*) FILTER (WHERE terminal AND result = 'completed' AND category <> 'completed'
        AND NOT EXISTS (SELECT 1 FROM projects_delivery_events e WHERE e.tenant_id = facts.tenant_id AND e.run_id = facts.id
          AND e.event_type = 'delivery.finalized' AND e.metadata->'run'->'finalization'->>'issueLifecycle' IN ('blocked', 'unchanged'))
        AND NOT EXISTS (SELECT 1 FROM projects_runs newer WHERE newer.tenant_id = facts.tenant_id AND newer.issue_id = facts.issue_id AND newer.number > facts.number)) AS "successfulRunWithOpenIssue",
      COUNT(*) FILTER (WHERE NOT terminal AND category = 'completed' AND status IN ('implementing', 'verifying') AND running_root) AS "completedIssueWithActiveRun",
      COUNT(*) FILTER (WHERE terminal AND result = 'completed' AND open_tasks) AS "successfulRunWithUnresolvedTasks",
      COUNT(*) FILTER (WHERE terminal AND result = 'completed'
        AND COALESCE(tracking_policy_snapshot::jsonb->>'verificationPolicy', 'recommended') = 'required'
        AND (open_checks OR NOT EXISTS (SELECT 1 FROM projects_verifications v WHERE v.run_id = facts.id AND v.tenant_id = facts.tenant_id
          AND v.evidence_provenance IS DISTINCT FROM 'external'))) AS "successfulRunWithUnresolvedVerification",
      COUNT(*) FILTER (WHERE terminal AND open_steps) AS "terminalRunWithOpenSteps",
      COUNT(*) FILTER (WHERE NOT terminal AND NOT live) AS "nonterminalRunWithoutRuntime",
      COUNT(*) FILTER (WHERE NOT terminal AND NOT live AND created_at <= ${timestamp - 86400}) AS "nonterminalRunBeyondInterruptionTtl"
    FROM facts
  `)
  return Object.fromEntries(
    Object.entries(rows[0]!).map(([key, value]) => [key, Number(value)])
  )
}

export function listNonterminalRuntime(tenantId: string) {
  return prisma.run.findMany({
    where: { tenantId, status: { notIn: ['completed', 'failed', 'canceled'] } },
    select: {
      id: true,
      createdAt: true,
      waitExpectedUntil: true,
      executions: {
        select: {
          id: true,
          createdAt: true,
          startedAt: true,
          lastServerActivityAt: true,
          status: true,
          harnessSession: { select: { status: true, metadata: true } },
        },
      },
    },
  })
}
