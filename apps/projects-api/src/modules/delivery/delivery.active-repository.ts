import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { ListActiveDeliveryWorkQuery } from '@876/projects/contracts'
import { LIVE_EXECUTION_TTL_SECONDS } from './delivery.presence.js'

// Select the page before loading its executions. Ranking stays in Postgres;
// completed history and report bodies never cross this boundary.
export function buildActiveWorkQuery(
  tenantId: string,
  query: ListActiveDeliveryWorkQuery & { limit: number }
): Prisma.Sql {
  const filters = [Prisma.sql`i.tenant_id = ${tenantId}`]
  if (query.projectId)
    filters.push(Prisma.sql`i.project_id = ${query.projectId}`)
  if (query.assigneeUserId)
    filters.push(Prisma.sql`i.assignee_user_id = ${query.assigneeUserId}`)

  return Prisma.sql`
    WITH live_issues AS (
      SELECT i.*, w.category AS workflow_category
      FROM projects_issues i
      JOIN projects_projects p ON p.id = i.project_id AND p.tenant_id = i.tenant_id
      LEFT JOIN projects_workflow_states w ON w.id = i.workflow_state_id AND w.tenant_id = i.tenant_id
      WHERE ${Prisma.join(filters, ' AND ')}
        AND i.deleted_at IS NULL AND i.completed_at IS NULL AND i.canceled_at IS NULL
        AND p.archived_at IS NULL
        AND COALESCE(w.category, '') NOT IN ('completed', 'canceled')
    ), run_candidates AS (
      SELECT i.id AS issue_id, r.id AS run_id,
        CASE WHEN e.running THEN 0 WHEN e.queued THEN 1
          WHEN r.status = 'implementing' THEN 2 WHEN r.status = 'verifying' THEN 3
          WHEN r.status = 'blocked' THEN 4 ELSE 5 END AS priority,
        GREATEST(r.updated_at, COALESCE(e.activity_at, 0), COALESCE(a.occurred_at, 0)) AS activity_at,
        a.event_type
      FROM live_issues i
      JOIN projects_implementation_runs r ON r.issue_id = i.id AND r.tenant_id = ${tenantId}
      LEFT JOIN LATERAL (
        SELECT bool_or(e.status = 'running') AS running,
          bool_or(e.status = 'queued') AS queued, MAX(e.updated_at) AS activity_at
        FROM projects_agent_executions e
        WHERE e.tenant_id = ${tenantId} AND e.run_id = r.id AND e.status IN ('running', 'queued')
      ) e ON TRUE
      LEFT JOIN LATERAL (
        SELECT a.occurred_at, a.event_type FROM projects_delivery_events a
        WHERE a.tenant_id = ${tenantId} AND a.run_id = r.id
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1
      ) a ON TRUE
      WHERE r.status NOT IN ('completed', 'failed', 'canceled')
        AND (r.status IN ('planning', 'ready', 'implementing', 'verifying', 'blocked') OR e.running OR e.queued)
    ), candidates AS (
      SELECT * FROM run_candidates
      UNION ALL
      SELECT i.id, NULL::text, 6, i.updated_at, NULL::text FROM live_issues i
      WHERE i.workflow_category = 'started'
        AND NOT EXISTS (SELECT 1 FROM run_candidates r WHERE r.issue_id = i.id)
    ), per_issue AS (
      SELECT *, row_number() OVER (
        PARTITION BY issue_id ORDER BY priority, activity_at DESC, run_id DESC NULLS LAST
      ) AS attempt_rank FROM candidates
    ), ordered AS (
      SELECT *, row_number() OVER (ORDER BY priority, activity_at DESC, issue_id) AS position
      FROM per_issue WHERE attempt_rank = 1
    ), page AS (
      SELECT * FROM ordered
      WHERE ${query.startingAfter ? Prisma.sql`position > (SELECT position FROM ordered WHERE issue_id = ${query.startingAfter})` : Prisma.sql`TRUE`}
        AND ${query.liveOnly ? Prisma.sql`run_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM projects_agent_executions live_execution
          LEFT JOIN projects_harness_sessions live_session
            ON live_session.tenant_id = live_execution.tenant_id
            AND live_session.id = live_execution.harness_session_id
          WHERE live_execution.tenant_id = ${tenantId}
            AND live_execution.run_id = ordered.run_id
            AND live_execution.status = 'running'
            AND GREATEST(
              live_execution.updated_at,
              COALESCE(live_session.last_seen_at, 0),
              COALESCE((SELECT MAX(live_event.occurred_at)
                FROM projects_delivery_events live_event
                WHERE live_event.tenant_id = ${tenantId}
                  AND live_event.execution_id = live_execution.id), 0)
            )
              >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${LIVE_EXECUTION_TTL_SECONDS}
        )` : Prisma.sql`TRUE`}
      ORDER BY position LIMIT ${query.limit + 1}
    ), execution_summaries AS (
      SELECT e.run_id, e.role, e.status, e.parent_execution_id, e.created_at, e.id,
        jsonb_build_object('id', e.id, 'role', e.role, 'status', e.status,
          'modelKey', e.model_key, 'rawModelIdentifier', e.raw_model_identifier,
          'harnessKey', e.harness_key, 'routeKey', e.route_key, 'startedAt', e.started_at,
          'harnessSessionId', e.harness_session_id,
          'sessionLastSeenAt', session.last_seen_at,
          'lastActivityAt', GREATEST(e.updated_at, COALESCE(a.occurred_at, 0)),
          'reportStatus', report.status) AS item
      FROM projects_agent_executions e
      JOIN page ON page.run_id = e.run_id
      LEFT JOIN LATERAL (
        SELECT a.occurred_at FROM projects_delivery_events a
        WHERE a.tenant_id = ${tenantId} AND a.execution_id = e.id
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1
      ) a ON TRUE
      LEFT JOIN LATERAL (
        SELECT report.status FROM projects_agent_execution_reports report
        WHERE report.tenant_id = ${tenantId} AND report.execution_id = e.id
        ORDER BY report.sequence DESC LIMIT 1
      ) report ON TRUE
      LEFT JOIN projects_harness_sessions session
        ON session.tenant_id = e.tenant_id AND session.id = e.harness_session_id
      WHERE e.tenant_id = ${tenantId} AND (e.status IN ('running', 'queued') OR e.role = 'orchestrator')
    )
    SELECT jsonb_build_object(
      'object', 'projects.active-delivery-work',
      'issue', jsonb_build_object('id', i.id, 'identifier', i.identifier, 'title', i.title,
        'status', i.status, 'assigneeUserId', i.assignee_user_id),
      'project', jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name),
      'run', CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', r.id, 'number', r.number, 'title', r.title, 'status', r.status,
        'strategy', r.strategy, 'startedAt', r.started_at,
        'harnessSessionId', r.harness_session_id,
        'executionPattern', r.execution_pattern, 'baseRevision', r.base_revision,
        'outcome', r.outcome, 'completionSummary', r.completion_summary) END,
      'currentStep', step.item, 'stepProgress', step.progress, 'orchestrator', orchestrator.item,
      'activeExecutions', COALESCE(executions.items, '[]'::jsonb),
      'branch', r.working_branch, 'blocked', COALESCE(r.status = 'blocked', FALSE),
      'taskCounts', COALESCE(task_counts.item, '{"total":0,"pending":0,"inProgress":0,"blocked":0,"completed":0,"canceled":0,"skipped":0,"failed":0}'::jsonb),
      'verification', COALESCE(verification.item, '{"passed":0,"failed":0,"pending":0,"skipped":0}'::jsonb),
      'harnessSession', session.item,
      'developmentLinks', COALESCE(development_links.items, '[]'::jsonb),
      'latestActivity', jsonb_build_object('type', page.event_type, 'at', page.activity_at)
    ) AS item
    FROM page
    JOIN live_issues i ON i.id = page.issue_id
    JOIN projects_projects p ON p.id = i.project_id AND p.tenant_id = ${tenantId}
    LEFT JOIN projects_implementation_runs r ON r.id = page.run_id AND r.tenant_id = ${tenantId}
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id', s.id, 'key', s.key, 'title', s.title, 'status', s.status) AS item,
        jsonb_build_object(
          'currentIndex', (SELECT COUNT(*) FROM projects_implementation_steps prior
            WHERE prior.tenant_id = ${tenantId} AND prior.run_id = r.id AND prior.position <= s.position),
          'total', (SELECT COUNT(*) FROM projects_implementation_steps all_steps
            WHERE all_steps.tenant_id = ${tenantId} AND all_steps.run_id = r.id)
        ) AS progress
      FROM projects_implementation_steps s
      WHERE s.tenant_id = ${tenantId} AND s.run_id = r.id AND s.status IN ('running', 'blocked', 'ready')
      ORDER BY CASE s.status WHEN 'running' THEN 0 WHEN 'blocked' THEN 1 ELSE 2 END, s.position, s.id LIMIT 1
    ) step ON TRUE
    LEFT JOIN LATERAL (
      SELECT e.item FROM execution_summaries e
      WHERE e.run_id = r.id AND e.role = 'orchestrator'
      ORDER BY (e.parent_execution_id IS NULL) DESC,
        CASE e.status WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END,
        e.created_at DESC, e.id DESC LIMIT 1
    ) orchestrator ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(e.item ORDER BY e.created_at, e.id) AS items
      FROM execution_summaries e
      WHERE e.run_id = r.id AND e.status IN ('running', 'queued')
    ) executions ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object(
        'total', COUNT(*),
        'pending', COUNT(*) FILTER (WHERE task_status = 'pending'),
        'inProgress', COUNT(*) FILTER (WHERE task_status = 'in-progress'),
        'blocked', COUNT(*) FILTER (WHERE task_status = 'blocked'),
        'completed', COUNT(*) FILTER (WHERE task_status = 'completed'),
        'canceled', COUNT(*) FILTER (WHERE task_status = 'canceled'),
        'skipped', COUNT(*) FILTER (WHERE task_status = 'skipped'),
        'failed', COUNT(*) FILTER (WHERE task_status = 'failed')
      ) AS item
      FROM (
        SELECT attempt.status AS task_status
        FROM projects_implementation_tasks task
        JOIN LATERAL (
          SELECT status FROM projects_implementation_task_attempts attempt
          WHERE attempt.tenant_id = ${tenantId}
            AND attempt.task_id = task.id AND attempt.run_id = r.id
          ORDER BY attempt.attempt_number DESC LIMIT 1
        ) attempt ON TRUE
        WHERE task.tenant_id = ${tenantId} AND task.issue_id = i.id
      ) task_statuses
    ) task_counts ON r.id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object(
        'passed', COUNT(*) FILTER (WHERE status = 'passed'),
        'failed', COUNT(*) FILTER (WHERE status = 'failed'),
        'pending', COUNT(*) FILTER (WHERE status = 'pending'),
        'skipped', COUNT(*) FILTER (WHERE status = 'skipped')
      ) AS item
      FROM projects_verification_checks
      WHERE tenant_id = ${tenantId} AND run_id = r.id
    ) verification ON r.id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id', s.id, 'harnessKey', s.harness_key,
        'status', s.status, 'lastSeenAt', s.last_seen_at) AS item
      FROM projects_harness_sessions s
      WHERE s.tenant_id = ${tenantId} AND s.id = r.harness_session_id
      LIMIT 1
    ) session ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(link.item ORDER BY link.updated_at DESC, link.id DESC) AS items
      FROM (
        SELECT jsonb_build_object('id', id, 'kind', kind, 'label', label,
          'url', url, 'state', state, 'repositoryId', repository_id) AS item,
          id, updated_at
        FROM work_item_development_links
        WHERE tenant_id = ${tenantId} AND work_item_id = i.id
          AND (implementation_run_id IS NULL OR implementation_run_id = r.id)
        ORDER BY updated_at DESC, id DESC LIMIT 20
      ) link
    ) development_links ON TRUE
    ORDER BY page.position
  `
}

export async function listActiveWork(
  tenantId: string,
  query: ListActiveDeliveryWorkQuery & { limit: number }
): Promise<{ item: unknown }[]> {
  return prisma.$queryRaw<{ item: unknown }[]>(
    buildActiveWorkQuery(tenantId, query)
  )
}
