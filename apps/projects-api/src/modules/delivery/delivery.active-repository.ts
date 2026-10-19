import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { z } from 'zod'
import { listRunReadiness } from './delivery.readiness-repository.js'
import {
  manualProjectIdentitySchema,
  projectIdentitySchema,
  resolveProjectIdentity,
} from '@876/projects/project-identity'
import type { ListActiveDeliveryWorkQuery } from '@876/projects/contracts'
import {
  effectiveTaskProjection,
  liveTaskPreviewSchema,
  runTaskAttemptSchema,
} from '@876/projects/contracts'
import { LIVE_EXECUTION_TTL_SECONDS } from './delivery.presence.js'
import {
  HOME_VISIBILITY_HORIZON_SECONDS,
  COMPLETED_GRACE_SECONDS,
  HANDOFF_GRACE_SECONDS,
  DECLARED_WAIT_MAX_SECONDS,
  TERMINAL_RECENT_GRACE_SECONDS,
} from './delivery.live-state.js'

// Select the page before loading its executions. Ranking stays in Postgres;
// completed history and report bodies never cross this boundary.
export function buildActiveWorkQuery(
  tenantId: string,
  query: ListActiveDeliveryWorkQuery & {
    limit: number
    milestoneIds?: string[]
    excludeMilestoneIds?: string[]
    perMilestoneLimit?: number
    liveView?: boolean
    includeAttention?: boolean
  }
): Prisma.Sql {
  const filters = [Prisma.sql`i.tenant_id = ${tenantId}`]
  if (query.issue)
    filters.push(
      Prisma.sql`(i.id = ${query.issue} OR i.identifier = ${query.issue})`
    )
  if (query.projectId)
    filters.push(Prisma.sql`i.project_id = ${query.projectId}`)
  if (query.assigneeUserId)
    filters.push(Prisma.sql`i.assignee_user_id = ${query.assigneeUserId}`)
  if (query.milestoneId)
    filters.push(Prisma.sql`i.milestone_id = ${query.milestoneId}`)
  if (query.milestoneIds?.length)
    filters.push(
      Prisma.sql`i.milestone_id IN (${Prisma.join(query.milestoneIds)})`
    )
  if (query.excludeMilestoneIds?.length)
    filters.push(
      Prisma.sql`(i.milestone_id IS NULL OR i.milestone_id NOT IN (${Prisma.join(query.excludeMilestoneIds)}))`
    )
  if (query.cycleId) filters.push(Prisma.sql`i.cycle_id = ${query.cycleId}`)

  return Prisma.sql`
    WITH lifecycle_blocks AS (
      SELECT event.run_id FROM projects_delivery_events event
      JOIN projects_runs blocked_run ON blocked_run.id = event.run_id AND blocked_run.tenant_id = event.tenant_id
      JOIN projects_issues blocked_issue ON blocked_issue.id = blocked_run.issue_id AND blocked_issue.tenant_id = event.tenant_id
      WHERE event.tenant_id = ${tenantId} AND event.event_type = 'delivery.finalized'
        AND event.metadata->'run'->'finalization'->>'issueLifecycle' = 'blocked'
        AND blocked_issue.completed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM projects_delivery_events retry WHERE retry.tenant_id = event.tenant_id
          AND retry.run_id = event.run_id AND retry.event_type = 'delivery.issue-lifecycle-retried')
        AND NOT EXISTS (SELECT 1 FROM projects_runs newer WHERE newer.tenant_id = event.tenant_id
          AND newer.issue_id = blocked_run.issue_id AND newer.number > blocked_run.number)
    ), fresh_runs AS (
      SELECT run_id FROM lifecycle_blocks
      UNION
      SELECT id AS run_id FROM projects_runs
        WHERE tenant_id = ${tenantId} AND updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
      UNION
      SELECT id FROM projects_runs
        WHERE tenant_id = ${tenantId} AND wait_expected_until BETWEEN FLOOR(EXTRACT(EPOCH FROM NOW())) AND FLOOR(EXTRACT(EPOCH FROM NOW())) + ${DECLARED_WAIT_MAX_SECONDS}
      UNION
      SELECT run_id FROM projects_executions
        WHERE tenant_id = ${tenantId} AND updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
      UNION
      SELECT run_id FROM projects_executions
        WHERE tenant_id = ${tenantId} AND status = 'running'
          AND last_server_activity_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
      UNION
      SELECT execution.run_id FROM projects_harness_sessions session
        JOIN projects_executions execution ON execution.harness_session_id = session.id AND execution.tenant_id = ${tenantId}
        WHERE session.tenant_id = ${tenantId} AND session.status = 'active'
          AND session.last_seen_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
      UNION
      SELECT run_id FROM projects_delivery_events
        WHERE tenant_id = ${tenantId} AND occurred_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS} AND run_id IS NOT NULL
      UNION
      SELECT id FROM projects_runs
        WHERE tenant_id = ${tenantId} AND status IN ('completed', 'failed')
          AND COALESCE(completed_at, updated_at) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${TERMINAL_RECENT_GRACE_SECONDS}
    ), selected_runs AS MATERIALIZED (
      SELECT * FROM projects_runs
      WHERE tenant_id = ${tenantId}
        AND ${query.liveView && !query.includeAttention ? Prisma.sql`id IN (SELECT run_id FROM fresh_runs)` : Prisma.sql`TRUE`}
    ), live_issues AS (
      SELECT i.*, w.category AS workflow_category
      FROM projects_issues i
      JOIN projects_projects p ON p.id = i.project_id AND p.tenant_id = i.tenant_id
      LEFT JOIN projects_workflow_states w ON w.id = i.workflow_state_id AND w.tenant_id = i.tenant_id
      WHERE ${Prisma.join(filters, ' AND ')}
        AND i.deleted_at IS NULL AND i.canceled_at IS NULL
        AND ${query.liveView ? Prisma.sql`TRUE` : Prisma.sql`i.completed_at IS NULL`}
        AND p.archived_at IS NULL
        AND ${query.liveView ? Prisma.sql`COALESCE(w.category, '') <> 'canceled'` : Prisma.sql`COALESCE(w.category, '') NOT IN ('completed', 'canceled')`}
    ), run_candidates AS (
      SELECT i.id AS issue_id, i.milestone_id AS milestone_id, r.id AS run_id,
        CASE WHEN e.running AND e.observed_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${LIVE_EXECUTION_TTL_SECONDS} THEN 0 WHEN e.queued THEN 1
          WHEN r.status = 'implementing' THEN 2 WHEN r.status = 'verifying' THEN 3
          WHEN r.status = 'blocked' THEN 4 ELSE 5 END AS priority,
        GREATEST(r.updated_at, COALESCE(e.activity_at, 0), COALESCE(a.occurred_at, 0), COALESCE(e.observed_at, 0)) AS activity_at,
        a.event_type,
        r.status AS run_status,
        r.number AS run_number
      FROM live_issues i
      JOIN selected_runs r ON r.issue_id = i.id AND r.tenant_id = ${tenantId}
      LEFT JOIN LATERAL (
        SELECT bool_or(e.status = 'running') AS running,
          bool_or(e.status = 'queued') AS queued, MAX(GREATEST(e.updated_at, COALESCE(e.last_server_activity_at, 0))) AS activity_at,
          MAX(s.last_seen_at) FILTER (WHERE e.status = 'running' AND s.status = 'active') AS observed_at
        FROM projects_executions e
        LEFT JOIN projects_harness_sessions s ON s.id = e.harness_session_id AND s.tenant_id = e.tenant_id
        WHERE e.tenant_id = ${tenantId} AND e.run_id = r.id
      ) e ON TRUE
      LEFT JOIN LATERAL (
        SELECT a.occurred_at, a.event_type FROM projects_delivery_events a
        WHERE a.tenant_id = ${tenantId} AND a.run_id = r.id
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1
      ) a ON TRUE
      WHERE ${
        query.liveView
          ? Prisma.sql`(r.id IN (SELECT run_id FROM lifecycle_blocks) OR r.status NOT IN ('completed', 'failed', 'canceled') OR
        (r.status IN ('completed', 'failed') AND COALESCE(r.completed_at, r.updated_at) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${TERMINAL_RECENT_GRACE_SECONDS}))`
          : Prisma.sql`(r.status NOT IN ('completed', 'failed', 'canceled') OR r.id IN (SELECT run_id FROM lifecycle_blocks))`
      }
        AND ${
          query.liveView && !query.includeAttention
            ? Prisma.sql`(r.id IN (SELECT run_id FROM lifecycle_blocks) OR r.status NOT IN ('completed', 'failed', 'canceled') OR GREATEST(r.updated_at, COALESCE(e.activity_at, 0), COALESCE(e.observed_at, 0), COALESCE(a.occurred_at, 0)) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
          OR r.wait_expected_until BETWEEN FLOOR(EXTRACT(EPOCH FROM NOW())) AND FLOOR(EXTRACT(EPOCH FROM NOW())) + ${DECLARED_WAIT_MAX_SECONDS}
          OR (r.status IN ('completed', 'failed') AND COALESCE(r.completed_at, r.updated_at) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${TERMINAL_RECENT_GRACE_SECONDS}))`
            : Prisma.sql`TRUE`
        }
        AND ${query.liveView && !query.includeAttention ? Prisma.sql`r.id IN (SELECT run_id FROM fresh_runs)` : Prisma.sql`TRUE`}
        AND (r.status IN ('planning', 'ready', 'implementing', 'verifying', 'blocked') OR e.running OR e.queued OR ${query.liveView ?? false})
    ), candidates AS (
      SELECT * FROM run_candidates
      UNION ALL
      SELECT i.id, i.milestone_id, NULL::text, 1, session.last_seen_at, NULL::text, NULL::text, NULL::int
      FROM live_issues i JOIN projects_harness_sessions session
        ON session.tenant_id = ${tenantId} AND session.project_id = i.project_id
        AND session.metadata->'admittedWork'->>'issueId' = i.id
        AND session.status = 'active'
      WHERE session.last_seen_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
        AND session.metadata->'admittedWork'->>'bound' = 'true'
        AND NOT EXISTS (SELECT 1 FROM run_candidates r WHERE r.issue_id = i.id)
      UNION ALL
      SELECT i.id, i.milestone_id, NULL::text, 6, i.updated_at, NULL::text, NULL::text, NULL::int FROM live_issues i
      WHERE ${
        query.liveView
          ? Prisma.sql`${query.includeAttention ?? false} AND EXISTS (
        SELECT 1 FROM work_item_development_links untracked_link
        WHERE untracked_link.tenant_id = ${tenantId} AND untracked_link.work_item_id = i.id
          AND untracked_link.kind IN ('branch', 'commit', 'pull-request')
          AND untracked_link.updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - 3600
      )`
          : Prisma.sql`i.workflow_category = 'started'`
      }
        AND NOT EXISTS (SELECT 1 FROM run_candidates r WHERE r.issue_id = i.id)
    ), per_issue AS (
      SELECT *, row_number() OVER (
        PARTITION BY issue_id ORDER BY
          run_status IN ('completed', 'failed', 'canceled'),
          run_number DESC,
          activity_at DESC, run_id DESC NULLS LAST
      ) AS attempt_rank FROM candidates
    ), ordered AS (
      SELECT *, row_number() OVER (ORDER BY priority, activity_at DESC, issue_id) AS position,
        row_number() OVER (PARTITION BY milestone_id ORDER BY priority, activity_at DESC, issue_id) AS milestone_position
      FROM per_issue WHERE attempt_rank = 1
    ), page AS (
      SELECT * FROM ordered
      WHERE ${query.startingAfter ? Prisma.sql`position > (SELECT position FROM ordered WHERE issue_id = ${query.startingAfter})` : Prisma.sql`TRUE`}
        AND ${query.perMilestoneLimit ? Prisma.sql`milestone_position <= ${query.perMilestoneLimit}` : Prisma.sql`TRUE`}
        AND ${
          query.liveOnly
            ? Prisma.sql`(run_id IS NULL OR EXISTS (
          SELECT 1 FROM projects_executions live_execution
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
        ))`
            : Prisma.sql`TRUE`
        }
      ORDER BY position LIMIT ${query.limit + 1}
    ), execution_summaries AS (
      SELECT e.run_id, e.role, e.status, e.parent_execution_id, e.created_at, e.id,
        jsonb_build_object('id', e.id, 'role', e.role, 'status', e.status,
          'parentExecutionId', e.parent_execution_id, 'delegationDepth', e.delegation_depth, 'briefId', e.brief_id,
          'finishedAt', e.finished_at, 'harnessVersion', e.harness_version,
          'controllerHarnessKey', e.controller_harness_key,
          'runtimeConfiguration', e.runtime_configuration,
          'leaseObservedAt', CASE WHEN session.status = 'active' AND session.metadata->>'leaseExecutionId' = e.id AND jsonb_typeof(session.metadata->'leaseObservedAt') = 'number' THEN (session.metadata->>'leaseObservedAt')::bigint ELSE NULL END,
          'modelProviderKey', e.model_provider_key,
          'modelKey', COALESCE(e.canonical_model_key, e.model_key), 'rawModelIdentifier', e.raw_model_identifier,
          'reasoningEffort', e.reasoning_effort,
          'rawReasoningEffort', e.raw_reasoning_effort,
          'harnessKey', e.harness_key, 'routeKey', e.route_key, 'startedAt', e.started_at,
          'harnessSessionId', e.harness_session_id,
          'sessionLastSeenAt', session.last_seen_at,
          'sessionStatus', session.status,
          'presenceFailure', session.metadata->'presenceFailure',
          'lastServerActivityAt', e.last_server_activity_at,
          'lastActivityAt', GREATEST(e.updated_at, COALESCE(a.occurred_at, 0)),
          'reportStatus', report.status) AS item
      FROM projects_executions e
      JOIN page ON page.run_id = e.run_id
      LEFT JOIN LATERAL (
        SELECT a.occurred_at FROM projects_delivery_events a
        WHERE a.tenant_id = ${tenantId} AND a.execution_id = e.id
          AND a.event_type NOT IN ('heartbeat', 'presence-renewed', 'session-heartbeat')
        ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1
      ) a ON TRUE
      LEFT JOIN LATERAL (
        SELECT report.status FROM projects_execution_reports report
        WHERE report.tenant_id = ${tenantId} AND report.execution_id = e.id
        ORDER BY report.sequence DESC LIMIT 1
      ) report ON TRUE
      LEFT JOIN projects_harness_sessions session
        ON session.tenant_id = e.tenant_id AND session.id = e.harness_session_id
      WHERE e.tenant_id = ${tenantId} AND (${query.liveView ?? false} OR e.status IN ('running', 'queued') OR e.role = 'orchestrator')
    )
    SELECT jsonb_build_object(
      'object', 'projects.active-delivery-work',
      'softwareEntities', COALESCE(software_entities.items, '[]'::jsonb),
      'issue', jsonb_build_object('id', i.id, 'identifier', i.identifier, 'title', i.title, 'summary', i.summary,
        'status', i.status, 'assigneeUserId', i.assignee_user_id),
      'project', jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name,
        'manualIdentity', p.manual_identity, 'detectedIdentity', p.detected_identity),
      'milestone', CASE WHEN milestone.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', milestone.id, 'key', milestone.key, 'name', milestone.name, 'summary', milestone.summary, 'status', milestone.status) END,
      'cycle', CASE WHEN cycle.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', cycle.id, 'number', cycle.number, 'name', cycle.name,
        'startsAt', cycle.starts_at, 'endsAt', cycle.ends_at) END,
      'run', CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', r.id, 'number', r.number, 'title', r.title, 'status', r.status,
        'strategy', r.strategy, 'startedAt', r.started_at,
        'harnessSessionId', r.harness_session_id,
        'executionPattern', r.execution_pattern, 'baseRevision', r.base_revision,
        'result', r.result, 'completionSummary', r.completion_summary,
        'issueLifecycleBlocked', r.id IN (SELECT run_id FROM lifecycle_blocks),
        'completedAt', r.completed_at,
        'declaredWait', CASE WHEN r.wait_reason IS NOT NULL AND r.wait_expected_until IS NOT NULL
          THEN jsonb_build_object('reason', r.wait_reason, 'expectedUntil', r.wait_expected_until) ELSE NULL END) END,
      'currentStep', step.item, 'stepProgress', step.progress, 'orchestrator', orchestrator.item,
      'activeExecutions', COALESCE(executions.items, '[]'::jsonb),
      'briefs', COALESCE(briefs.items, '[]'::jsonb),
      'branch', r.working_branch, 'blocked', COALESCE(r.status = 'blocked', FALSE),
      'meaningfulActivityAt', GREATEST(r.updated_at, COALESCE(task_counts.activity_at, 0),
        COALESCE((SELECT MAX(e.updated_at) FROM projects_executions e WHERE e.tenant_id = ${tenantId} AND e.run_id = r.id), 0),
        COALESCE((SELECT MAX(a.occurred_at) FROM projects_delivery_events a WHERE a.tenant_id = ${tenantId} AND a.run_id = r.id AND a.event_type NOT IN ('heartbeat', 'presence-renewed', 'session-heartbeat')), 0)),
      'taskCounts', COALESCE(task_counts.item, '{"total":0,"pending":0,"inProgress":0,"blocked":0,"completed":0,"canceled":0,"skipped":0,"failed":0}'::jsonb),
      'taskPreview', COALESCE(task_counts.preview, '{"current":[],"upcoming":[],"recent":[]}'::jsonb),
      'semanticTasks', COALESCE(task_counts.all_tasks, '[]'::jsonb),
      'trackingSystemWork', EXISTS (SELECT 1 FROM projects_issue_labels issue_label
        JOIN projects_labels label ON label.id = issue_label.label_id AND label.tenant_id = ${tenantId}
        WHERE issue_label.issue_id = i.id AND label.name = 'tracking-system'),
      'verification', COALESCE(verification.item, '{"passed":0,"failed":0,"pending":0,"skipped":0}'::jsonb),
      'harnessSession', session.item,
      'developmentLinks', COALESCE(development_links.items, '[]'::jsonb),
      'untrackedActivityAt', CASE WHEN NOT EXISTS (
        SELECT 1 FROM projects_runs tracked_run
        JOIN projects_executions tracked_execution ON tracked_execution.run_id = tracked_run.id AND tracked_execution.tenant_id = ${tenantId}
        WHERE tracked_run.issue_id = i.id AND tracked_run.tenant_id = ${tenantId}
          AND GREATEST(tracked_execution.created_at, tracked_execution.updated_at) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - 3600
      ) THEN (SELECT MAX(untracked_link.updated_at) FROM work_item_development_links untracked_link
        WHERE untracked_link.tenant_id = ${tenantId} AND untracked_link.work_item_id = i.id
          AND untracked_link.kind IN ('branch', 'commit', 'pull-request')
          AND untracked_link.updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - 3600) ELSE NULL END,
      'recentEvents', COALESCE(recent_events.items, '[]'::jsonb),
      'latestActivity', jsonb_build_object('type', page.event_type, 'at', page.activity_at)
    ) AS item
    FROM page
    JOIN live_issues i ON i.id = page.issue_id
    JOIN projects_projects p ON p.id = i.project_id AND p.tenant_id = ${tenantId}
    LEFT JOIN projects_milestones milestone
      ON milestone.id = i.milestone_id AND milestone.tenant_id = ${tenantId}
      AND milestone.project_id = i.project_id AND milestone.deleted_at IS NULL
    LEFT JOIN projects_cycles cycle
      ON cycle.id = i.cycle_id AND cycle.tenant_id = ${tenantId}
      AND (cycle.project_id IS NULL OR cycle.project_id = i.project_id)
      AND cycle.deleted_at IS NULL
    LEFT JOIN projects_runs r ON r.id = page.run_id AND r.tenant_id = ${tenantId}
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id', event.id, 'type', event.event_type,
        'at', event.occurred_at, 'summary', LEFT(REPLACE(event.event_type, '-', ' '), 90),
        'issueIdentifier', i.identifier) ORDER BY event.occurred_at DESC, event.id DESC) AS items
      FROM (SELECT id, event_type, occurred_at FROM projects_delivery_events
        WHERE tenant_id = ${tenantId} AND run_id = r.id
          AND event_type NOT IN ('heartbeat', 'presence-renewed', 'session-heartbeat')
        ORDER BY occurred_at DESC, id DESC LIMIT 5) event
    ) recent_events ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id', selected.id, 'key', selected.key, 'name', selected.name)
        ORDER BY selected.name, selected.id) AS items
      FROM (
        SELECT DISTINCT entity.id, entity.key, entity.name
        FROM projects_software_entity_links entity_link
        JOIN projects_software_entities entity ON entity.id = entity_link.entity_id
          AND entity.tenant_id = ${tenantId} AND entity.project_id = i.project_id
          AND entity.archived_at IS NULL
        WHERE entity_link.tenant_id = ${tenantId}
          AND ((entity_link.subject_type = 'issue' AND entity_link.subject_id = i.id)
            OR (r.id IS NOT NULL AND entity_link.subject_type = 'run' AND entity_link.subject_id = r.id))
        ORDER BY entity.name, entity.id LIMIT 3
      ) selected
    ) software_entities ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id', s.id, 'key', s.key, 'title', s.title, 'status', s.status, 'kind', s.kind, 'startedAt', s.started_at) AS item,
        jsonb_build_object(
          'currentIndex', (SELECT COUNT(*) FROM projects_run_steps prior
            WHERE prior.tenant_id = ${tenantId} AND prior.run_id = r.id AND prior.position <= s.position),
          'total', (SELECT COUNT(*) FROM projects_run_steps all_steps
            WHERE all_steps.tenant_id = ${tenantId} AND all_steps.run_id = r.id)
        ) AS progress
      FROM projects_run_steps s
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
      WHERE e.run_id = r.id AND (${query.liveView ?? false} OR e.status IN ('running', 'queued'))
    ) executions ON TRUE
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title,
        'position', b.position, 'status', b.status,
        'assignedExecutionId', (SELECT e.id FROM projects_executions e
          WHERE e.tenant_id = ${tenantId} AND e.brief_id = b.id AND e.run_id = r.id
          ORDER BY (e.status = 'running') DESC, e.created_at DESC, e.id LIMIT 1))
        ORDER BY b.position, b.id) AS items
      FROM projects_briefs b WHERE b.tenant_id = ${tenantId} AND b.run_id = r.id
    ) briefs ON TRUE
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
      ) AS item,
      MAX(activity_at) AS activity_at,
      COALESCE(jsonb_agg(preview ORDER BY position, id), '[]'::jsonb) AS all_tasks,
      jsonb_build_object(
        'current', COALESCE(jsonb_agg(preview ORDER BY position, id) FILTER (WHERE task_status = 'in-progress' AND rank <= 2), '[]'::jsonb),
        'upcoming', COALESCE(jsonb_agg(preview ORDER BY position, id) FILTER (WHERE task_status = 'pending' AND rank <= 2), '[]'::jsonb),
        'recent', COALESCE(jsonb_agg(preview ORDER BY completed_at DESC, id) FILTER (WHERE task_status = 'completed' AND rank <= 1), '[]'::jsonb)
      ) AS preview
      FROM (
        SELECT task.id, task.position, attempt.status AS task_status, attempt.completed_at,
          GREATEST(task.updated_at, attempt.updated_at) AS activity_at,
          ROW_NUMBER() OVER (PARTITION BY attempt.status ORDER BY
            CASE WHEN attempt.status = 'completed' THEN attempt.completed_at END DESC NULLS LAST,
            task.position, task.id) AS rank,
          jsonb_build_object('id', task.id, 'title', task.title, 'status', attempt.status,
            'activeForm', task.active_form, 'taskClass', task.task_class,
            'startedAt', attempt.started_at, 'completedAt', attempt.completed_at) AS preview
        FROM projects_run_tasks task
        JOIN LATERAL (
          SELECT status, started_at, completed_at, updated_at FROM projects_run_task_attempts attempt
          WHERE attempt.tenant_id = ${tenantId}
            AND attempt.task_id = task.id AND attempt.run_id = r.id
          ORDER BY attempt.attempt_number DESC LIMIT 1
        ) attempt ON TRUE
        WHERE task.tenant_id = ${tenantId} AND task.issue_id = i.id
          AND NOT (task.origin = 'harness'
            AND EXISTS (SELECT 1 FROM projects_run_task_sync_links native_link WHERE native_link.tenant_id = ${tenantId} AND native_link.task_id = task.id)
            AND NOT EXISTS (SELECT 1 FROM projects_run_task_sync_links native_link WHERE native_link.tenant_id = ${tenantId} AND native_link.task_id = task.id AND COALESCE((native_link.metadata->>'stale')::boolean, FALSE) = FALSE))
      ) task_statuses
    ) task_counts ON r.id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object(
        'passed', COUNT(*) FILTER (WHERE status = 'passed'),
        'githubChecksPending', COALESCE(bool_or(status = 'pending' AND external_url LIKE 'https://github.com/%/actions/runs/%'), FALSE),
        'githubChecksFailed', COALESCE(bool_or(status = 'failed' AND external_url LIKE 'https://github.com/%/actions/runs/%'), FALSE),
        'failed', COUNT(*) FILTER (WHERE status = 'failed'),
        'pending', COUNT(*) FILTER (WHERE status = 'pending'),
        'skipped', COUNT(*) FILTER (WHERE status = 'skipped'),
        'activityAt', MAX(updated_at)
      ) AS item
      FROM projects_verifications
      WHERE tenant_id = ${tenantId} AND run_id = r.id
    ) verification ON r.id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id', s.id, 'harnessKey', s.harness_key,
        'status', s.status, 'lastSeenAt', s.last_seen_at,
        'admittedAt', (s.metadata->'admittedWork'->>'admittedAt')::bigint,
        'activity', s.metadata->'admittedWork'->>'activity') AS item
      FROM projects_harness_sessions s
      WHERE s.tenant_id = ${tenantId} AND (s.id = r.harness_session_id OR
        (r.id IS NULL AND s.project_id = i.project_id AND s.status = 'active' AND s.metadata->'admittedWork'->>'issueId' = i.id))
      ORDER BY s.last_seen_at DESC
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
          AND (run_id IS NULL OR run_id = r.id)
        ORDER BY updated_at DESC, id DESC LIMIT 20
      ) link
    ) development_links ON TRUE
    ORDER BY page.position
  `
}

export async function listActiveWork(
  tenantId: string,
  query: ListActiveDeliveryWorkQuery & {
    limit: number
    milestoneIds?: string[]
    excludeMilestoneIds?: string[]
    perMilestoneLimit?: number
    liveView?: boolean
    includeAttention?: boolean
  }
): Promise<{ item: unknown }[]> {
  const rows = await prisma.$queryRaw<{ item: unknown }[]>(
    buildActiveWorkQuery(tenantId, query)
  )
  const identities = rows.map(({ item }) =>
    z.object({ run: z.object({ id: z.string() }).nullable() }).parse(item)
  )
  const readiness = await listRunReadiness(
    tenantId,
    identities.flatMap((item) => (item.run ? [item.run.id] : []))
  )
  return rows.map(({ item }, index) => {
    const parsed = z
      .object({
        semanticTasks: z
          .array(
            liveTaskPreviewSchema.extend({
              status: runTaskAttemptSchema.shape.status,
            })
          )
          .optional(),
        trackingSystemWork: z.boolean().optional(),
        project: z
          .object({
            manualIdentity: manualProjectIdentitySchema.nullable(),
            detectedIdentity: projectIdentitySchema.nullable(),
          })
          .passthrough(),
      })
      .passthrough()
      .parse(item)
    const { manualIdentity, detectedIdentity, ...project } = parsed.project
    const { semanticTasks, trackingSystemWork, ...work } = parsed
    const tasks = semanticTasks
      ?.map((task) => {
        const projection = effectiveTaskProjection(task, trackingSystemWork)
        return {
          ...task,
          headlineEligible: projection.headlineEligible,
          lintCodes: projection.lintCodes,
        }
      })
      .filter((task) => task.headlineEligible)
    const taskCounts = tasks
      ? {
          total: tasks.length,
          pending: tasks.filter((task) => task.status === 'pending').length,
          inProgress: tasks.filter((task) => task.status === 'in-progress')
            .length,
          blocked: tasks.filter((task) => task.status === 'blocked').length,
          completed: tasks.filter((task) => task.status === 'completed').length,
          canceled: tasks.filter((task) => task.status === 'canceled').length,
          skipped: tasks.filter((task) => task.status === 'skipped').length,
          failed: tasks.filter((task) => task.status === 'failed').length,
        }
      : undefined
    return {
      item: {
        ...work,
        finalizationReadiness: readiness.get(identities[index]!.run?.id ?? ''),
        ...(tasks
          ? {
              taskCounts,
              taskPreview: {
                current: tasks
                  .filter((task) => task.status === 'in-progress')
                  .slice(0, 2),
                upcoming: tasks
                  .filter((task) => task.status === 'pending')
                  .slice(0, 2),
                recent: tasks
                  .filter((task) => task.status === 'completed')
                  .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
                  .slice(0, 1),
              },
            }
          : {}),
        project: {
          ...project,
          identity: resolveProjectIdentity(manualIdentity, detectedIdentity),
        },
      },
    }
  })
}

export async function listActiveMilestoneRollups(
  tenantId: string,
  projectId?: string,
  limit = 25,
  includeAttention = false
) {
  return prisma.$queryRaw<
    {
      id: string
      key: string
      name: string
      status: string
      projectId: string
      projectKey: string
      projectName: string
      manualIdentity: unknown
      detectedIdentity: unknown
      summary: string | null
      completedAt: number | null
      issueTotal: number
      issueCompleted: number
      issueActive: number
      issueBlocked: number
      lastCompletedIssue: {
        id: string
        identifier: string
        title: string
        completedAt: number
      } | null
      nextIssue: {
        id: string
        identifier: string
        title: string
        status: string
        priority: string
      } | null
      cycle: { id: string; number: number; name: string } | null
      latestActivityAt: number | null
    }[]
  >(Prisma.sql`
    WITH issue_state AS (
      SELECT i.id, i.milestone_id, i.project_id, i.workflow_state_id,
        i.identifier, i.title, i.status, i.priority, i.position, i.created_at,
        i.started_at, i.completed_at, i.canceled_at, i.deleted_at, i.updated_at,
        i.cycle_id, w.category AS workflow_category,
        (i.completed_at IS NOT NULL OR COALESCE(w.category = 'completed', FALSE)) AS is_completed,
        (i.canceled_at IS NOT NULL OR COALESCE(w.category = 'canceled', FALSE)) AS is_canceled,
        COALESCE(w.category = 'blocked', FALSE) AS is_blocked,
        EXISTS (
          SELECT 1 FROM projects_runs run
          WHERE run.tenant_id = ${tenantId} AND run.issue_id = i.id
            AND run.status NOT IN ('completed', 'failed', 'canceled')
        ) AS has_nonterminal_run,
        EXISTS (
          SELECT 1 FROM projects_runs run
          WHERE run.tenant_id = ${tenantId} AND run.issue_id = i.id
            AND run.status NOT IN ('completed', 'failed', 'canceled')
            AND (run.updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
              OR run.wait_expected_until > FLOOR(EXTRACT(EPOCH FROM NOW()))
              OR EXISTS (
                SELECT 1 FROM projects_executions execution
                LEFT JOIN projects_harness_sessions session ON session.id = execution.harness_session_id AND session.tenant_id = ${tenantId}
                WHERE execution.run_id = run.id AND execution.tenant_id = ${tenantId}
                  AND GREATEST(execution.updated_at, COALESCE(session.last_seen_at, 0)) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
              ))
        ) AS has_current_run,
        EXISTS (
          SELECT 1 FROM projects_issue_dependencies dependency
          JOIN projects_issues predecessor ON predecessor.id = dependency.predecessor_issue_id
            AND predecessor.tenant_id = dependency.tenant_id
          LEFT JOIN projects_workflow_states predecessor_state
            ON predecessor_state.id = predecessor.workflow_state_id
            AND predecessor_state.tenant_id = predecessor.tenant_id
          WHERE dependency.tenant_id = ${tenantId}
            AND dependency.successor_issue_id = i.id
            AND predecessor.completed_at IS NULL
            AND predecessor.canceled_at IS NULL
            AND predecessor_state.category IS DISTINCT FROM 'completed'
            AND predecessor_state.category IS DISTINCT FROM 'canceled'
        ) AS is_dependency_blocked
      FROM projects_issues i
      JOIN projects_projects p ON p.id = i.project_id AND p.tenant_id = i.tenant_id
      LEFT JOIN projects_workflow_states w ON w.id = i.workflow_state_id AND w.tenant_id = i.tenant_id
      WHERE i.tenant_id = ${tenantId} AND i.deleted_at IS NULL AND i.milestone_id IS NOT NULL
        AND p.archived_at IS NULL
        AND (${projectId ?? null}::text IS NULL OR i.project_id = ${projectId ?? null})
    ), rollup AS (
      SELECT milestone_id,
        COUNT(*)::int AS issue_total,
        COUNT(*) FILTER (WHERE is_completed)::int AS issue_completed,
        COUNT(*) FILTER (WHERE NOT is_completed AND NOT is_canceled)::int AS issue_incomplete,
        COUNT(*) FILTER (WHERE has_current_run
          AND NOT is_completed AND NOT is_canceled)::int AS issue_active,
        COUNT(*) FILTER (WHERE (is_blocked OR is_dependency_blocked)
          AND NOT is_completed AND NOT is_canceled)::int AS issue_blocked,
        BOOL_OR(started_at IS NOT NULL OR has_nonterminal_run) AS has_started_work,
        BOOL_OR(is_completed AND GREATEST(updated_at, COALESCE(completed_at, 0))
          >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HANDOFF_GRACE_SECONDS}) AS has_recent_completion,
        MAX(GREATEST(updated_at, COALESCE(completed_at, 0), COALESCE(canceled_at, 0))) AS latest_activity_at
      FROM issue_state
      WHERE milestone_id IS NOT NULL
      GROUP BY milestone_id
    )
    SELECT m.id, m.key, m.name, m.status, m.completed_at AS "completedAt", p.id AS "projectId",
      p.key AS "projectKey", p.name AS "projectName", m.summary,
      p.manual_identity AS "manualIdentity", p.detected_identity AS "detectedIdentity",
      rollup.issue_total AS "issueTotal", rollup.issue_completed AS "issueCompleted",
      rollup.issue_active AS "issueActive", rollup.issue_blocked AS "issueBlocked",
      (SELECT jsonb_build_object('id', issue.id, 'identifier', issue.identifier,
        'title', issue.title, 'completedAt', COALESCE(issue.completed_at, issue.updated_at))
       FROM issue_state issue WHERE issue.milestone_id = m.id AND issue.is_completed
       ORDER BY COALESCE(issue.completed_at, issue.updated_at) DESC, issue.id LIMIT 1) AS "lastCompletedIssue",
      (SELECT jsonb_build_object('id', issue.id, 'identifier', issue.identifier,
        'title', issue.title, 'status', issue.status, 'priority', issue.priority)
       FROM issue_state issue
       WHERE issue.milestone_id = m.id AND NOT issue.is_completed AND NOT issue.is_canceled
         AND issue.started_at IS NULL
         AND COALESCE(issue.workflow_category, '') <> 'started'
         AND COALESCE(issue.workflow_category, '') <> 'blocked'
         AND NOT EXISTS (SELECT 1 FROM projects_runs run
           WHERE run.tenant_id = ${tenantId} AND run.issue_id = issue.id
             AND run.status NOT IN ('completed', 'failed', 'canceled'))
         AND NOT EXISTS (SELECT 1 FROM projects_issue_dependencies dependency
           JOIN issue_state predecessor ON predecessor.id = dependency.predecessor_issue_id
           WHERE dependency.tenant_id = ${tenantId} AND dependency.successor_issue_id = issue.id
             AND NOT predecessor.is_completed AND NOT predecessor.is_canceled)
       ORDER BY issue.position, CASE issue.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1
         WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END, issue.created_at, issue.id LIMIT 1) AS "nextIssue",
      (SELECT jsonb_build_object('id', cycle.id, 'number', cycle.number, 'name', cycle.name)
       FROM issue_state issue JOIN projects_cycles cycle ON cycle.id = issue.cycle_id
       WHERE issue.milestone_id = m.id AND cycle.tenant_id = ${tenantId} AND cycle.deleted_at IS NULL
       ORDER BY cycle.number DESC, cycle.id LIMIT 1) AS cycle,
      rollup.latest_activity_at AS "latestActivityAt"
    FROM rollup
    JOIN projects_milestones m ON m.id = rollup.milestone_id AND m.tenant_id = ${tenantId}
    JOIN projects_projects p ON p.id = m.project_id AND p.tenant_id = m.tenant_id
    WHERE m.deleted_at IS NULL AND m.status <> 'canceled'
      AND rollup.issue_total >= 2
      AND (${includeAttention} OR EXISTS (
        SELECT 1 FROM projects_issues candidate_issue
        JOIN projects_runs candidate_run
          ON candidate_run.issue_id = candidate_issue.id AND candidate_run.tenant_id = ${tenantId}
        WHERE candidate_issue.milestone_id = m.id AND candidate_issue.tenant_id = ${tenantId}
          AND candidate_run.status <> 'canceled'
          AND (candidate_run.updated_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
            OR (candidate_run.status IN ('completed', 'failed') AND COALESCE(candidate_run.completed_at, candidate_run.updated_at) >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${TERMINAL_RECENT_GRACE_SECONDS})
            OR candidate_run.wait_expected_until BETWEEN FLOOR(EXTRACT(EPOCH FROM NOW())) AND FLOOR(EXTRACT(EPOCH FROM NOW())) + ${DECLARED_WAIT_MAX_SECONDS} OR EXISTS (
            SELECT 1 FROM projects_executions candidate_execution
            LEFT JOIN projects_harness_sessions candidate_session
              ON candidate_session.id = candidate_execution.harness_session_id
              AND candidate_session.tenant_id = ${tenantId}
            WHERE candidate_execution.run_id = candidate_run.id AND candidate_execution.tenant_id = ${tenantId}
              AND GREATEST(candidate_execution.updated_at, COALESCE(candidate_session.last_seen_at, 0))
                >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
          ) OR EXISTS (
            SELECT 1 FROM projects_delivery_events candidate_event
            WHERE candidate_event.run_id = candidate_run.id AND candidate_event.tenant_id = ${tenantId}
              AND candidate_event.occurred_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${HOME_VISIBILITY_HORIZON_SECONDS}
          ))
      ) OR rollup.has_recent_completion)
      AND (m.status <> 'completed' OR m.completed_at >= FLOOR(EXTRACT(EPOCH FROM NOW())) - ${COMPLETED_GRACE_SECONDS})
      AND (m.status = 'completed' OR m.status IN ('active', 'paused') OR
        (m.status = 'open' AND (rollup.has_started_work OR rollup.has_recent_completion)))
    ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'open' THEN 1 ELSE 2 END,
      rollup.latest_activity_at DESC NULLS LAST, m.position, m.id
    LIMIT ${limit + 1}
  `)
}
