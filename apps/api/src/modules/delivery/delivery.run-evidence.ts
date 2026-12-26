import { Prisma } from '../../db/generated/prisma/client.js'
import {
  bigints,
  readSections,
  type SectionReader,
} from '../../db/json-sections.js'
import type { deriveRunAttempts } from './delivery.attempt-service.js'
import type { deriveRunMilestones } from './delivery.milestone-service.js'

type AttemptEvidence = Parameters<typeof deriveRunAttempts>[1]
type MilestoneEvidence = Parameters<typeof deriveRunMilestones>[2]
type Task = { runId: string; taskId: string; createdAt: number }
type Launch = {
  id: string
  runId: string
  parentExecutionId: string
  startedAt: number
}
type Report = {
  id: string
  runId: string
  executionId: string
  kind: string
  status: string
  result: string | null
  submittedAt: number
  finalizedAt: number | null
}
type Link = Omit<
  MilestoneEvidence['links'][number],
  'createdAt' | 'updatedAt'
> & { createdAt: number; updatedAt: number }
type Attempt = Omit<
  AttemptEvidence[number],
  'createdAt' | 'startedAt' | 'reports'
> & {
  createdAt: number
  startedAt: number | null
  reports: AttemptEvidence[number]['reports'] | null
}

/**
 * The evidence behind the milestones and attempts that sessions show, in one
 * statement. Of each milestone kind only the first per Run and the first per
 * Execution in `executionIds` are read. Attempts are whole for the Runs of root
 * sessions, which list them, and limited to `executionIds` elsewhere.
 */
export async function listRunEvidence(
  tx: Prisma.TransactionClient,
  tenantId: string,
  input: { runIds: readonly string[]; executionIds: readonly string[] },
  read: SectionReader = readSections
): Promise<{
  milestones: MilestoneEvidence
  attempts: AttemptEvidence
}> {
  const reportColumns = Prisma.sql`t.id, e.run_id AS "runId",
    t.execution_id AS "executionId", t.kind, t.status, t.result,
    t.submitted_at AS "submittedAt", t.finalized_at AS "finalizedAt"`
  const linkColumns = Prisma.sql`l.id, coalesce(l.run_id, e.run_id) AS "runId",
    l.execution_id AS "executionId", l.kind, l.state, l.url,
    l.created_at AS "createdAt", l.updated_at AS "updatedAt"`
  const launchColumns = Prisma.sql`id, run_id AS "runId",
    parent_execution_id AS "parentExecutionId", started_at AS "startedAt"`
  const executionReports = Prisma.sql`projects_executions e
    JOIN projects_execution_reports t
      ON t.tenant_id = e.tenant_id AND t.execution_id = e.id`
  const verification = Prisma.sql`t.kind = 'verification' AND t.status = 'final'
    AND t.finalized_at IS NOT NULL AND t.result IN ('completed', 'failed')`
  const found = await read<{
    tasks: Task
    launches: Launch
    reports: Report
    verifications: Report
    links: Link
    attempts: Attempt
  }>(
    tx,
    {
      tasks: Prisma.sql`
        SELECT DISTINCT ON (run_id) run_id AS "runId", task_id AS "taskId",
          created_at AS "createdAt"
        FROM projects_run_task_attempts
        WHERE tenant_id = ${tenantId} AND run_id IN (SELECT id FROM runs)
        ORDER BY run_id, created_at, task_id`,
      launches: Prisma.sql`
        (SELECT DISTINCT ON (run_id) ${launchColumns}
        FROM projects_executions
        WHERE tenant_id = ${tenantId} AND run_id IN (SELECT id FROM runs)
          AND parent_execution_id IS NOT NULL AND started_at IS NOT NULL
        ORDER BY run_id, started_at, id)
        UNION
        SELECT ${launchColumns}
        FROM projects_executions
        WHERE tenant_id = ${tenantId} AND id IN (SELECT id FROM shown)
          AND parent_execution_id IS NOT NULL AND started_at IS NOT NULL`,
      reports: Prisma.sql`
        (SELECT DISTINCT ON (e.run_id) ${reportColumns}
        FROM ${executionReports}
        WHERE e.tenant_id = ${tenantId} AND e.run_id IN (SELECT id FROM runs)
        ORDER BY e.run_id, t.submitted_at, t.id)
        UNION
        (SELECT DISTINCT ON (e.id) ${reportColumns}
        FROM ${executionReports}
        WHERE e.tenant_id = ${tenantId} AND e.id IN (SELECT id FROM shown)
        ORDER BY e.id, t.submitted_at, t.id)`,
      verifications: Prisma.sql`
        (SELECT DISTINCT ON (e.run_id, t.result) ${reportColumns}
        FROM ${executionReports}
        WHERE e.tenant_id = ${tenantId} AND e.run_id IN (SELECT id FROM runs)
          AND ${verification}
        ORDER BY e.run_id, t.result, t.finalized_at, t.id)
        UNION
        (SELECT DISTINCT ON (e.id, t.result) ${reportColumns}
        FROM ${executionReports}
        WHERE e.tenant_id = ${tenantId} AND e.id IN (SELECT id FROM shown)
          AND ${verification}
        ORDER BY e.id, t.result, t.finalized_at, t.id)`,
      // The first opened and the first updated link of each kind and state,
      // of each Run and of each shown Execution.
      links: Prisma.sql`
        SELECT id, "runId", "executionId", kind, state, url, "createdAt", "updatedAt"
        FROM (
          SELECT ${linkColumns},
            row_number() OVER (PARTITION BY coalesce(l.run_id, e.run_id), l.kind
              ORDER BY l.created_at, l.id) AS opened,
            row_number() OVER (PARTITION BY coalesce(l.run_id, e.run_id), l.kind, l.state
              ORDER BY l.updated_at, l.id) AS reached,
            row_number() OVER (PARTITION BY coalesce(l.run_id, e.run_id), l.execution_id, l.kind
              ORDER BY l.created_at, l.id) AS own_opened,
            row_number() OVER (PARTITION BY coalesce(l.run_id, e.run_id), l.execution_id, l.kind, l.state
              ORDER BY l.updated_at, l.id) AS own_reached
          FROM work_item_development_links l
          LEFT JOIN projects_executions e
            ON e.tenant_id = l.tenant_id AND e.id = l.execution_id AND l.run_id IS NULL
          WHERE l.tenant_id = ${tenantId} AND l.kind IN ('pull-request', 'deploy')
            AND coalesce(l.run_id, e.run_id) IN (SELECT id FROM runs)
        ) ranked WHERE opened = 1 OR reached = 1
          OR ("executionId" IN (SELECT id FROM shown)
            AND (own_opened = 1 OR own_reached = 1))`,
      attempts: Prisma.sql`
        SELECT e.id, e.run_id AS "runId", e.assigned_issue_id AS "assignedIssueId",
          e.brief_id AS "briefId", e.created_at AS "createdAt", e.status,
          e.started_at AS "startedAt",
          (SELECT json_build_object('revision', v.revision) FROM projects_brief_revisions v
            WHERE v.tenant_id = e.tenant_id AND v.id = e.brief_revision_id) AS "briefRevision",
          (SELECT json_agg(json_build_object('sequence', t.sequence, 'result', t.result))
            FROM projects_execution_reports t
            WHERE t.tenant_id = e.tenant_id AND t.execution_id = e.id
              AND t.status <> 'superseded'
              AND t.result IN ('partial', 'completed', 'failed')) AS reports
        FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.parent_execution_id IS NOT NULL
          AND e.assigned_issue_id IS NOT NULL
          AND (e.id IN (SELECT id FROM shown)
            OR e.run_id IN (SELECT run_id FROM projects_executions root
              WHERE root.tenant_id = ${tenantId} AND root.id IN (SELECT id FROM shown)
                AND root.parent_execution_id IS NULL))`,
    },
    Prisma.sql`WITH runs AS (SELECT unnest(${[...input.runIds]}::text[]) AS id),
      shown AS (SELECT unnest(${[...input.executionIds]}::text[]) AS id)`
  )
  return {
    milestones: {
      tasks: found.tasks.map((row) => bigints(row, ['createdAt'])),
      executions: found.launches.map((row) => bigints(row, ['startedAt'])),
      reports: [
        ...new Map(
          [...found.reports, ...found.verifications].map((row) => [row.id, row])
        ).values(),
      ].map(({ runId, ...row }) => ({
        ...bigints(row, ['submittedAt', 'finalizedAt']),
        execution: { runId },
      })),
      links: found.links.map((row) => bigints(row, ['createdAt', 'updatedAt'])),
    },
    attempts: found.attempts.map((row) => ({
      ...bigints(row, ['createdAt', 'startedAt']),
      reports: row.reports ?? [],
    })),
  }
}
