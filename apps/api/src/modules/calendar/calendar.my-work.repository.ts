import {
  isActiveAgentSession,
  type AgentSession,
} from '@876/projects/contracts'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { bigints, readSections } from '../../db/json-sections.js'
import { toDbUnixSeconds } from '../../platform/timestamps.js'
import { sessionPresence } from '../agent-sessions/agent-session.mapper.js'
import { HANDOFF_RUNTIME_PROVIDER } from '../delivery/handoff-runtime.js'
import {
  MY_WORK_SECTION_LIMIT,
  type MyWorkAccess,
  type MyWorkAgentIssueRow,
  type MyWorkCompletedRow,
  type MyWorkDelegatedRunRow,
  type MyWorkIssueRow,
  type MyWorkSectionRows,
} from './calendar.repository.js'

const DAY_SECONDS = 24 * 60 * 60
/** Runs finished longer ago than this leave the Delegated section. */
const DELEGATED_FINISHED_WINDOW_SECONDS = 7 * DAY_SECONDS
const DELEGATED_RUN_LIMIT = 200

export type MyWorkIssueSections = {
  assigned: MyWorkSectionRows<MyWorkIssueRow>
  created: MyWorkSectionRows<MyWorkIssueRow>
  agentWork: MyWorkSectionRows<MyWorkAgentIssueRow>
  teamIssues: MyWorkSectionRows<MyWorkIssueRow>
  inProgress: MyWorkSectionRows<MyWorkIssueRow>
  due: MyWorkSectionRows<MyWorkIssueRow>
  completedToday: MyWorkSectionRows<MyWorkCompletedRow>
  runs: MyWorkDelegatedRunRow[]
  /** Executions with a live session on a Run the user created. */
  activeExecutionIds: Set<string>
  /** Issues of completed Runs whose latest close was an agent's. */
  agentClosed: Set<string>
}

export type MyWorkIssueInput = {
  tenantId: string
  userId: string
  access: MyWorkAccess
  now: number
  startOfToday: number
}

function oneOf(column: Prisma.Sql, values: readonly string[]) {
  return values.length
    ? Prisma.sql`${column} IN (${Prisma.join([...values])})`
    : Prisma.sql`FALSE`
}

/** The Projects and Teams the caller may read, over the Issue `i`. */
function readableBy(access: MyWorkAccess) {
  const project = access.readableProjectIds
    ? Prisma.sql`AND (${oneOf(Prisma.sql`i.project_id`, access.readableProjectIds)}
        ${access.allowUnassignedWorkspace ? Prisma.sql`OR i.project_id IS NULL` : Prisma.empty})`
    : Prisma.empty
  const team =
    access.readableTeamIds === undefined
      ? Prisma.empty
      : Prisma.sql`AND (i.team_id IS NULL
          OR ${oneOf(Prisma.sql`i.team_id`, access.readableTeamIds)})`
  return Prisma.sql`${project} ${team}`
}

/** The Executions of Runs the user created. */
function userExecutions(tenantId: string, userId: string) {
  return Prisma.sql`SELECT e.id FROM projects_executions e
    JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
    WHERE e.tenant_id = ${tenantId} AND r.created_by_user_id = ${userId}`
}

function commonTables({ tenantId, userId, access }: MyWorkIssueInput) {
  return Prisma.sql`WITH readable AS NOT MATERIALIZED (
      SELECT i.id, i.project_id, p.key AS project_key, i.identifier, i.title,
        i.priority, i.due_date,
        i.planned_start_date, i.planned_finish_date, i.updated_at,
        i.team_id, i.assignee_user_id, i.creator_user_id,
        i.creator_actor_type, i.creator_actor_id,
        s.name AS state_name, s.category, s.archived_at AS state_archived_at
      FROM projects_issues i
      JOIN projects_workflow_states s
        ON s.tenant_id = i.tenant_id AND s.id = i.workflow_state_id
      LEFT JOIN projects_projects p
        ON p.tenant_id = i.tenant_id AND p.id = i.project_id
      WHERE i.tenant_id = ${tenantId} AND i.deleted_at IS NULL
        AND i.archived_at IS NULL ${readableBy(access)}
    ), open AS NOT MATERIALIZED (
      SELECT * FROM readable
      WHERE state_archived_at IS NULL
        AND category IN ('backlog', 'unstarted', 'started')
    ), running AS (
      -- What can be a live session; presence is decided in code.
      SELECT e.id, e.status, e.started_at, e.created_at, e.finished_at,
        e.session_outcome, e.last_server_activity_at, e.assigned_issue_id,
        r.issue_id AS run_issue_id, r.status AS run_status,
        b.execution_id AS binding_id, b.runtime_status, b.heartbeat_at,
        b.runtime_updated_at, b.authority, m.last_mcp_activity_at
      FROM projects_executions e
      JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
      LEFT JOIN projects_execution_runtime_bindings b
        ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
      LEFT JOIN projects_execution_runtime_projections m
        ON m.tenant_id = e.tenant_id AND m.execution_id = e.id
      WHERE e.tenant_id = ${tenantId} AND e.status = 'running'
        AND r.created_by_user_id = ${userId}
        AND b.provider IS DISTINCT FROM ${HANDOFF_RUNTIME_PROVIDER}
        AND (
          e.parent_execution_id IS NOT NULL
          OR EXISTS (SELECT 1 FROM projects_executions c
            WHERE c.tenant_id = e.tenant_id AND c.parent_execution_id = e.id)
          OR (
            (e.session_title IS NOT NULL OR e.started_at IS NOT NULL)
            AND EXISTS (SELECT 1 FROM projects_executions x
              WHERE x.tenant_id = r.tenant_id AND x.run_id = r.id
                AND x.session_title IS NOT NULL)
          )
        )
    )`
}

const ISSUE_COLUMNS = Prisma.sql`o.id, o.project_id AS "projectId",
  o.project_key AS "projectKey", o.identifier, o.title, o.priority,
  o.due_date AS "dueDate", o.planned_start_date AS "plannedStartDate",
  o.planned_finish_date AS "plannedFinishDate", o.updated_at AS "updatedAt",
  json_build_object('name', o.state_name, 'category', o.category)
    AS "workflowState"`

/** Urgent first, then newest, then by id in code unit order. */
const RANKED = Prisma.sql`ORDER BY CASE o.priority WHEN 'urgent' THEN 0
  WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
  o.updated_at DESC, o.id COLLATE "C"`

/** The top rows of one section, each carrying the count of all its matches. */
function section(condition: Prisma.Sql) {
  return Prisma.sql`SELECT ${ISSUE_COLUMNS}, (COUNT(*) OVER ())::int AS total
    FROM open o WHERE ${condition} ${RANKED} LIMIT ${MY_WORK_SECTION_LIMIT}`
}

function sectionQueries(input: MyWorkIssueInput) {
  const { tenantId, userId, access, now, startOfToday } = input
  const mine = Prisma.sql`o.assignee_user_id = ${userId}`
  const executions = userExecutions(tenantId, userId)
  const since = toDbUnixSeconds(now - DELEGATED_FINISHED_WINDOW_SECONDS)
  return {
    assigned: section(mine),
    inProgress: section(Prisma.sql`${mine} AND o.category = 'started'`),
    due: section(Prisma.sql`${mine} AND o.due_date IS NOT NULL
      AND o.due_date < ${toDbUnixSeconds(now + 7 * DAY_SECONDS)}`),
    teamIssues: section(
      Prisma.sql`${oneOf(Prisma.sql`o.team_id`, access.memberTeamIds ?? [])}
        AND (o.assignee_user_id IS NULL OR o.assignee_user_id <> ${userId})`
    ),
    created: section(Prisma.sql`(o.creator_user_id = ${userId}
      OR (o.creator_actor_type = 'agent'
        AND o.creator_actor_id IN (${executions})))`),
    // Not cut to the section: which of the sessions are live is decided later.
    agentWork: Prisma.sql`SELECT ${ISSUE_COLUMNS} FROM open o
      WHERE o.id IN (SELECT COALESCE(assigned_issue_id, run_issue_id) FROM running)
      ${RANKED}`,
    running: Prisma.sql`SELECT * FROM running`,
    runs: Prisma.sql`SELECT r.id AS "runId", r.status AS "runStatus",
        r.completed_at AS "runCompletedAt", ${ISSUE_COLUMNS},
        (SELECT json_build_object(
            'id', e.id, 'status', e.status, 'startedAt', e.started_at)
          FROM projects_executions e
          WHERE e.tenant_id = r.tenant_id AND e.run_id = r.id
          ORDER BY e.started_at DESC NULLS LAST, e.created_at DESC
          LIMIT 1) AS "latestExecution",
        EXISTS (SELECT 1 FROM projects_decisions d
          WHERE d.tenant_id = r.tenant_id AND d.run_id = r.id
            AND d.status = 'proposed'
            AND (d.kind = 'open-question' OR d.title LIKE 'OPEN:%'
              OR d.body_markdown LIKE 'OPEN:%')) AS "hasOpenDecision",
        (SELECT v.actor_type FROM projects_issue_events v
          WHERE v.tenant_id = r.tenant_id AND v.issue_id = r.issue_id
            AND v.type = 'closed'
          ORDER BY v.created_at DESC LIMIT 1) AS "closedBy"
      FROM projects_runs r
      JOIN readable o ON o.id = r.issue_id
      WHERE r.tenant_id = ${tenantId} AND r.created_by_user_id = ${userId}
        AND (r.status NOT IN ('completed', 'canceled', 'failed')
          OR r.updated_at >= ${since})
      ORDER BY r.updated_at DESC, r.id ASC LIMIT ${DELEGATED_RUN_LIMIT}`,
    // Closed by the user or their agents since the start of their day.
    completedToday: Prisma.sql`SELECT ${ISSUE_COLUMNS},
        closed.created_at AS "completedAt",
        closed.actor_user_id = ${userId} AS "byMe",
        (COUNT(*) OVER ())::int AS total
      FROM (
        SELECT DISTINCT ON (v.issue_id) v.issue_id, v.actor_user_id, v.created_at
        FROM projects_issue_events v
        WHERE v.tenant_id = ${tenantId} AND v.type = 'closed'
          AND v.created_at >= ${toDbUnixSeconds(startOfToday)}
          AND v.created_at <= ${toDbUnixSeconds(now)}
          AND (v.actor_user_id = ${userId}
            OR (v.actor_type = 'agent' AND v.actor_id IN (${executions})))
        ORDER BY v.issue_id, v.created_at DESC
      ) closed
      JOIN readable o ON o.id = closed.issue_id
      WHERE o.category = 'completed'
      ORDER BY closed.created_at DESC, o.id COLLATE "C"
      LIMIT ${MY_WORK_SECTION_LIMIT}`,
  }
}

type Ranked = MyWorkIssueRow & { total: number }

type RunningRecord = {
  id: string
  status: string
  started_at: number | null
  created_at: number
  finished_at: number | null
  session_outcome: string | null
  last_server_activity_at: number | null
  assigned_issue_id: string | null
  run_issue_id: string
  run_status: string
  binding_id: string | null
  runtime_status: string | null
  heartbeat_at: number | null
  runtime_updated_at: number | null
  authority: string | null
  last_mcp_activity_at: number | null
}

type RunRecord = MyWorkIssueRow & {
  runId: string
  runStatus: string
  runCompletedAt: number | null
  latestExecution: MyWorkDelegatedRunRow['latestExecution']
  hasOpenDecision: boolean
  closedBy: string | null
}

type Sections = {
  assigned: Ranked
  inProgress: Ranked
  due: Ranked
  teamIssues: Ranked
  created: Ranked
  agentWork: MyWorkIssueRow
  running: RunningRecord
  runs: RunRecord
  completedToday: Ranked & { completedAt: number; byMe: boolean | null }
}

/** The presence rules of the Live View, over the columns read above. */
function isLive(row: RunningRecord, now: number): boolean {
  const stored = bigints(row, [
    'started_at',
    'created_at',
    'finished_at',
    'last_server_activity_at',
    'heartbeat_at',
    'runtime_updated_at',
    'last_mcp_activity_at',
  ])
  const presence = sessionPresence(
    {
      startedAt: stored.started_at,
      createdAt: stored.created_at!,
      finishedAt: stored.finished_at,
      sessionOutcome: row.session_outcome,
      lastServerActivityAt: stored.last_server_activity_at,
      run: { status: row.run_status },
      runtimeBinding:
        row.binding_id === null
          ? null
          : {
              runtimeStatus: row.runtime_status!,
              heartbeatAt: stored.heartbeat_at,
              runtimeUpdatedAt: stored.runtime_updated_at,
              authority: row.authority!,
            },
    },
    stored.last_mcp_activity_at,
    now * 1000
  )
  const iso = (value: number | null) =>
    value === null ? null : new Date(value * 1000).toISOString()
  return isActiveAgentSession(
    {
      executionStatus: row.status,
      state: presence.state,
      outcome: row.session_outcome,
      processStatus: presence.processStatus,
      processHeartbeatAt: presence.processHeartbeatAt,
      endedAt: iso(row.finished_at),
      startedAt: iso(row.started_at ?? row.created_at)!,
      lastActivityAt: presence.lastActivityAt,
    } as AgentSession,
    now * 1000
  )
}

function ranked(rows: readonly Ranked[]): MyWorkSectionRows<MyWorkIssueRow> {
  return { rows: [...rows], totalCount: rows[0]?.total ?? 0 }
}

/** One current Execution for each Issue: the latest live one. */
function agentRows(
  candidates: readonly MyWorkIssueRow[],
  live: readonly RunningRecord[]
): MyWorkSectionRows<MyWorkAgentIssueRow> {
  const executionByIssue = new Map<string, RunningRecord>()
  for (const execution of live) {
    const issueId = execution.assigned_issue_id ?? execution.run_issue_id
    const current = executionByIssue.get(issueId)
    if (!current || (execution.started_at ?? 0) > (current.started_at ?? 0))
      executionByIssue.set(issueId, execution)
  }
  const rows = candidates.flatMap((row) => {
    const execution = executionByIssue.get(row.id)
    if (!execution) return []
    const { id, status, started_at: startedAt } = execution
    return [{ ...row, execution: { id, status, startedAt } }]
  })
  return {
    rows: rows.slice(0, MY_WORK_SECTION_LIMIT),
    totalCount: rows.length,
  }
}

/** Every Issue section of My Work in one statement. */
export async function readMyWorkIssues(
  input: MyWorkIssueInput
): Promise<MyWorkIssueSections> {
  const rows = await readSections<Sections>(
    prisma,
    sectionQueries(input),
    commonTables(input)
  )
  const live = rows.running.filter((row) => isLive(row, input.now))
  const agentClosed = new Set(
    rows.runs
      .filter(
        (run) => run.runStatus === 'completed' && run.closedBy === 'agent'
      )
      .map((run) => run.id)
  )
  return {
    assigned: ranked(rows.assigned),
    inProgress: ranked(rows.inProgress),
    due: ranked(rows.due),
    teamIssues: ranked(rows.teamIssues),
    created: ranked(rows.created),
    agentWork: agentRows(rows.agentWork, live),
    completedToday: {
      rows: rows.completedToday.map((row) => ({
        issue: row,
        completedBy: row.byMe ? ('me' as const) : ('agent' as const),
        completedAt: row.completedAt,
      })),
      totalCount: rows.completedToday[0]?.total ?? 0,
    },
    runs: rows.runs.map((run) => ({
      runId: run.runId,
      runStatus: run.runStatus,
      runCompletedAt: run.runCompletedAt,
      issue: run,
      latestExecution: run.latestExecution,
      hasOpenDecision: run.hasOpenDecision,
    })),
    activeExecutionIds: new Set(live.map((row) => row.id)),
    agentClosed,
  }
}
