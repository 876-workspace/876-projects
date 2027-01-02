/** The statements of the live records. Each reads a whole page at once. */
import {
  compareLiveAgents,
  LIVE_LIMITS,
  RUN_STATUSES,
  type LiveAgentCounts,
  type LiveAgentPreview,
  type LiveState,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { bigints, readSections } from '../../db/json-sections.js'
import {
  HEARD_RUNTIME_STATUSES,
  heardCutoff,
  TERMINAL_EXECUTION_STATUS_LIST,
  TERMINAL_RUN_STATUSES,
  UNPLANNED_ACTOR_ID,
} from '../delivery/delivery.lifecycle.js'
import { HANDOFF_RUNTIME_PROVIDER } from '../delivery/handoff-runtime.js'
import { WAITING_STATES } from '../execution-requests/execution-request.policy.js'
import {
  TOOL_ITEM_KINDS,
  type RuntimeItemInput,
} from './agent-session.mapper.js'
import {
  isSessionExecution,
  lookup,
  runRootsAndStrays,
  withinHops,
} from './agent-session.tree-repository.js'

/** The states of a queue request whose session has not necessarily begun. */
const OPEN_LAUNCH_STATES = [...WAITING_STATES, 'reserved', 'starting']

const OPEN_RUN_STATUSES = RUN_STATUSES.filter(
  (status) => !TERMINAL_RUN_STATUSES.includes(status)
)

/** A launch that waits for a machine or is starting (D04). */
export type QueuedLaunch = {
  /** The id its Execution has or will have. */
  id: string
  parentId: string
  runId: string
  issueId: string
  briefId: string
  briefTitle: string | null
  machineId: string | null
  reasonCode: string | null
  reasonDetail: string | null
  createdAt: number
  updatedAt: number
  projectId: string
  /** Null when there is no Execution yet. */
  executionStatus: string | null
}

/** The open queue requests of a tenant, oldest first. */
export async function queuedLaunches(
  tx: Prisma.TransactionClient,
  tenantId: string
): Promise<QueuedLaunch[]> {
  const { launches } = await readSections<{ launches: QueuedLaunch }>(tx, {
    launches: Prisma.sql`
      SELECT d.task_id AS id, d.parent_execution_id AS "parentId",
        d.run_id AS "runId", d.issue_id AS "issueId", d.brief_id AS "briefId",
        b.title AS "briefTitle", d.machine_id AS "machineId",
        d.reason_code AS "reasonCode", d.reason_detail AS "reasonDetail",
        d.created_at AS "createdAt", d.updated_at AS "updatedAt",
        r.project_id AS "projectId", e.status AS "executionStatus"
      FROM projects_run_dispatch_items d
      JOIN projects_runs r ON r.tenant_id = d.tenant_id AND r.id = d.run_id
      LEFT JOIN projects_briefs b
        ON b.tenant_id = d.tenant_id AND b.id = d.brief_id
      LEFT JOIN projects_executions e
        ON e.tenant_id = d.tenant_id AND e.id = d.task_id
      WHERE d.tenant_id = ${tenantId}
        AND d.state = ANY(${OPEN_LAUNCH_STATES}::text[])
      ORDER BY d.created_at, d.id`,
  })
  return launches
}

/** What the record of a root says about its agents. */
export type AgentSummary = {
  counts: LiveAgentCounts
  preview: LiveAgentPreview[]
}

// Only the state places one agent of a preview before another.
const inState = (state: LiveState) => ({ id: '', state, started_at: 0 })

/**
 * The agents under each root, however long ago they ended. The walk follows
 * `lineageOutlines`, and the states are those of `liveState`.
 */
export async function agentSummaries(
  tx: Prisma.TransactionClient,
  tenantId: string,
  rootIds: readonly string[],
  readableProjectIds?: ReadonlySet<string>,
  /** The moment the processes are judged at, in milliseconds. */
  at = Date.now()
): Promise<Map<string, AgentSummary>> {
  const summaries = new Map<string, AgentSummary>(
    rootIds.map((id) => [
      id,
      {
        counts: { queued: 0, running: 0, finished: 0, failed: 0, total: 0 },
        preview: [],
      },
    ])
  )
  if (!rootIds.length) return summaries
  const ids = [...rootIds]
  const readable = readableProjectIds
    ? Prisma.sql`AND r.project_id = ANY(${[...readableProjectIds]}::text[])`
    : Prisma.empty
  const rows = await tx.$queryRaw<
    {
      rootId: string
      state: LiveState
      count: number
      /** The newest of them. */
      first: Omit<LiveAgentPreview, 'state'>[]
    }[]
  >(Prisma.sql`
    WITH RECURSIVE roots AS (
      SELECT unnest(${ids}::text[]) AS id
    ), ${runRootsAndStrays(
      tenantId,
      Prisma.sql`SELECT own.run_id FROM projects_executions own
        WHERE own.tenant_id = ${tenantId} AND own.id = ANY(${ids}::text[])`
    )}, walk AS (
      SELECT id AS root_id, id, 0 AS hop FROM roots
      UNION
      SELECT run_root.id, strays.id, 0 FROM strays
      JOIN run_root ON run_root.run_id = strays.run_id
      WHERE run_root.id IN (SELECT id FROM roots)
      UNION
      SELECT walk.root_id, e.id, walk.hop + 1 FROM walk
      ${lookup(tenantId, Prisma.sql`found.parent_execution_id = walk.id`)}
      WHERE ${withinHops(Prisma.sql`walk.hop`)}
    ), members AS MATERIALIZED (
      -- Once each, also when stored parents form a circle.
      SELECT DISTINCT root_id, id FROM walk
    ), launches AS MATERIALIZED (
      SELECT d.task_id, d.parent_execution_id, d.run_id, d.created_at
      FROM projects_run_dispatch_items d
      WHERE d.tenant_id = ${tenantId}
        AND d.state = ANY(${OPEN_LAUNCH_STATES}::text[])
    ), counted AS (
      SELECT m.root_id, m.id,
        CASE
          WHEN e.session_outcome = 'failed' THEN 'failed'
          WHEN e.session_outcome IS NOT NULL THEN 'finished'
          WHEN e.status IN ('completed', 'canceled') THEN 'finished'
          WHEN e.status = ANY(${[...TERMINAL_EXECUTION_STATUS_LIST]}::text[])
            OR e.finished_at IS NOT NULL THEN 'failed'
          -- As endedWithRun: a process that is still heard runs on.
          WHEN r.status = ANY(${[...TERMINAL_RUN_STATUSES]}::text[])
            AND NOT COALESCE(
              b.runtime_status = ANY(${[...HEARD_RUNTIME_STATUSES]}::text[])
              AND COALESCE(b.heartbeat_at, b.runtime_updated_at) > ${heardCutoff(at)},
              false)
            THEN CASE r.status WHEN 'failed' THEN 'failed' ELSE 'finished' END
          WHEN e.status = 'queued' OR b.runtime_status = 'pending' THEN 'queued'
          ELSE 'running'
        END AS state,
        COALESCE(NULLIF(b.harness, ''), e.harness_key) AS harness,
        COALESCE(NULLIF(b.model, ''), e.raw_model_identifier, e.model_key)
          AS model,
        COALESCE(e.started_at, e.created_at) AS begun
      FROM members m
      ${lookup(tenantId, Prisma.sql`found.id = m.id`)}
      JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
      LEFT JOIN projects_execution_runtime_bindings b
        ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
      WHERE m.id <> m.root_id
        AND b.provider IS DISTINCT FROM ${HANDOFF_RUNTIME_PROVIDER}
        AND ${isSessionExecution} ${readable}
      UNION
      SELECT m.root_id, d.task_id, 'queued', NULL, NULL, min(d.created_at)
      FROM members m
      JOIN launches d ON d.parent_execution_id = m.id
      JOIN projects_runs r ON r.tenant_id = ${tenantId} AND r.id = d.run_id
      WHERE NOT EXISTS (SELECT 1 FROM projects_executions begun
        WHERE begun.tenant_id = ${tenantId} AND begun.id = d.task_id) ${readable}
      GROUP BY m.root_id, d.task_id
    )
    SELECT root_id AS "rootId", state, count(*)::int AS count,
      to_json((array_agg(json_build_object('harness', harness, 'model', model)
        ORDER BY begun DESC, id))[1:${LIVE_LIMITS.preview}::int]) AS first
    FROM counted GROUP BY root_id, state`)
  rows.sort((a, b) => compareLiveAgents(inState(a.state), inState(b.state)))
  for (const { rootId, state, count, first } of rows) {
    const { counts, preview } = summaries.get(rootId)!
    counts[state] = count
    counts.total += count
    preview.push(
      ...first
        .slice(0, LIVE_LIMITS.preview - preview.length)
        .map((agent) => ({ state, ...agent }))
    )
  }
  return summaries
}

export type RecordBinding = {
  authority: string
  harness: string | null
  model: string | null
  reasoningEffort: string | null
  runtimeStatus: string
  heartbeatAt: bigint | null
  runtimeUpdatedAt: bigint | null
  machineId: string | null
}

export type RecordTask = {
  id: string
  title: string
  status: string
  issueId: string
  startedAt: number | null
}

/** One Execution with what its record shows. */
export type RecordSession = {
  id: string
  runId: string
  parentExecutionId: string | null
  briefId: string | null
  assignedIssueId: string | null
  status: string
  role: string
  nativeRef: string | null
  sessionTitle: string | null
  sessionStage: string | null
  sessionOutcome: string | null
  sessionActivityText: string | null
  sessionActivityKind: string | null
  sessionActivitySource: string | null
  sessionActivityAt: bigint | null
  /** Judges the line above; Phase 6 shows it. */
  activityConfirmedAt: bigint | null
  identitySources: Prisma.JsonValue
  harnessKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  rawReasoningEffort: string | null
  createdAt: bigint
  startedAt: bigint | null
  finishedAt: bigint | null
  lastServerActivityAt: bigint | null
  lastMcpActivityAt: bigint | null
  lastRuntimeEventAt: bigint | null
  runTitle: string
  runStatus: string
  runIssueId: string
  briefTitle: string | null
  taskTitle: string | null
  parentTitle: string | null
  parentRunTitle: string | null
  binding: RecordBinding | null
  /** Its todos, ordered by position. */
  tasks: RecordTask[]
  /** The newest report that is not a recovery one. */
  reportId: string | null
  /** The newest tool that is still open. */
  tool: RuntimeItemInput | null
}

export type RecordIssue = {
  id: string
  identifier: string
  title: string
  status: string
  goalId: string | null
  creatorActorId: string | null
  projectId: string | null
  /** Completed or canceled. */
  closed: boolean
}

/** An orchestrator of a page, and its agents that run or wait, in order. */
export type Card = {
  rootId: string
  agents: readonly { id: string; launchIssueId: string | null }[]
}

type SessionRecord = Omit<RecordSession, 'binding' | 'tasks' | 'tool'> & {
  binding: RecordBinding | null
}
type ToolRecord = Omit<RuntimeItemInput, 'startedAt' | 'endedAt'> & {
  executionId: string
  startedAt: number
}

/**
 * The Executions of one page and the Issues they and their queue requests
 * name, in one statement.
 */
export async function recordRows(
  tx: Prisma.TransactionClient,
  tenantId: string,
  ids: readonly string[],
  cards: readonly Card[] = []
): Promise<{
  sessions: Map<string, RecordSession>
  issues: Map<string, RecordIssue>
  /**
   * By orchestrator: the Issues it claims, then those of its agents. Which of
   * them the card names is decided by the record.
   */
  cardIssues: Map<string, string[]>
}> {
  if (!ids.length)
    return { sessions: new Map(), issues: new Map(), cardIssues: new Map() }
  const roots = cards.map((card) => card.rootId)
  const agents = cards.flatMap((card) => card.agents)
  const agentIds = agents.map((agent) => agent.id)
  const launchIssueIds = agents.flatMap((agent) => agent.launchIssueId ?? [])
  const found = await readSections<{
    sessions: SessionRecord
    tasks: RecordTask & { executionId: string }
    issues: RecordIssue
    reports: { executionId: string; id: string }
    tools: ToolRecord
    claims: { executionId: string; issueId: string }
    work: { id: string; assignedIssueId: string | null; runIssueId: string }
  }>(
    tx,
    {
      sessions: Prisma.sql`
        SELECT e.id, e.run_id AS "runId",
          e.parent_execution_id AS "parentExecutionId", e.brief_id AS "briefId",
          e.assigned_issue_id AS "assignedIssueId", e.status, e.role,
          e.native_ref AS "nativeRef", e.session_title AS "sessionTitle",
          e.session_stage AS "sessionStage",
          e.session_outcome AS "sessionOutcome",
          e.session_activity_text AS "sessionActivityText",
          e.session_activity_kind AS "sessionActivityKind",
          e.session_activity_source AS "sessionActivitySource",
          e.session_activity_at AS "sessionActivityAt",
          e.activity_confirmed_at AS "activityConfirmedAt",
          e.identity_sources AS "identitySources",
          e.harness_key AS "harnessKey", e.model_key AS "modelKey",
          e.raw_model_identifier AS "rawModelIdentifier",
          e.reasoning_effort AS "reasoningEffort",
          e.raw_reasoning_effort AS "rawReasoningEffort",
          e.created_at AS "createdAt", e.started_at AS "startedAt",
          e.finished_at AS "finishedAt",
          e.last_server_activity_at AS "lastServerActivityAt",
          p.last_mcp_activity_at AS "lastMcpActivityAt",
          p.last_runtime_event_at AS "lastRuntimeEventAt",
          r.title AS "runTitle", r.status AS "runStatus",
          r.issue_id AS "runIssueId", brief.title AS "briefTitle",
          task.title AS "taskTitle", parent.session_title AS "parentTitle",
          parent_run.title AS "parentRunTitle",
          CASE WHEN b.execution_id IS NOT NULL THEN json_build_object(
            'authority', b.authority, 'harness', b.harness, 'model', b.model,
            'reasoningEffort', b.reasoning_effort,
            'runtimeStatus', b.runtime_status, 'heartbeatAt', b.heartbeat_at,
            'runtimeUpdatedAt', b.runtime_updated_at,
            'machineId', b.machine_id) END AS binding
        FROM shown e
        JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
        LEFT JOIN projects_execution_runtime_bindings b
          ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
        LEFT JOIN projects_execution_runtime_projections p
          ON p.tenant_id = e.tenant_id AND p.execution_id = e.id
        LEFT JOIN projects_briefs brief
          ON brief.tenant_id = e.tenant_id AND brief.id = e.brief_id
        LEFT JOIN projects_run_tasks task
          ON task.tenant_id = e.tenant_id AND task.id = e.task_id
        LEFT JOIN projects_executions parent
          ON parent.tenant_id = e.tenant_id AND parent.id = e.parent_execution_id
        LEFT JOIN projects_runs parent_run
          ON parent_run.tenant_id = e.tenant_id AND parent_run.id = parent.run_id`,
      tasks: Prisma.sql`SELECT * FROM todos ORDER BY position, id`,
      issues: Prisma.sql`
        SELECT i.id, i.identifier, i.title, i.status, i.goal_id AS "goalId",
          i.creator_actor_id AS "creatorActorId", i.project_id AS "projectId",
          (i.completed_at IS NOT NULL OR i.canceled_at IS NOT NULL) AS closed
        FROM projects_issues i
        WHERE i.tenant_id = ${tenantId} AND i.id IN (
          SELECT assigned_issue_id FROM shown WHERE assigned_issue_id IS NOT NULL
          UNION SELECT r.issue_id FROM projects_runs r
            WHERE r.tenant_id = ${tenantId} AND r.id IN (SELECT run_id FROM shown)
          UNION SELECT "issueId" FROM todos
          UNION SELECT d.issue_id FROM projects_run_dispatch_items d
            WHERE d.tenant_id = ${tenantId} AND d.task_id = ANY(${[...ids]}::text[])
          UNION SELECT issue_id FROM claimed
          UNION SELECT assigned_issue_id FROM work
            WHERE assigned_issue_id IS NOT NULL
          UNION SELECT run_issue_id FROM work
          UNION SELECT unnest(${launchIssueIds}::text[]))`,
      claims: Prisma.sql`SELECT execution_id AS "executionId",
          issue_id AS "issueId"
        FROM claimed ORDER BY started_at, id`,
      work: Prisma.sql`SELECT id, assigned_issue_id AS "assignedIssueId",
          run_issue_id AS "runIssueId"
        FROM work`,
      reports: Prisma.sql`
        SELECT DISTINCT ON (execution_id) execution_id AS "executionId", id
        FROM projects_execution_reports
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM shown)
          AND kind <> 'recovery'
        ORDER BY execution_id, submitted_at DESC, sequence DESC, id DESC`,
      tools: Prisma.sql`
        SELECT DISTINCT ON (execution_id) id, execution_id AS "executionId",
          kind, title, status, started_at AS "startedAt",
          json_build_object('toolName', safe_attributes_json->'toolName',
            'tool_name', safe_attributes_json->'tool_name') AS "safeAttributesJson"
        FROM projects_execution_items
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM shown)
          AND ended_at IS NULL AND status NOT IN ('completed', 'failed')
          AND kind = ANY(${[...TOOL_ITEM_KINDS]}::text[])
        ORDER BY execution_id, started_at DESC, id DESC`,
    },
    Prisma.sql`WITH shown AS MATERIALIZED (
        SELECT e.* FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.id = ANY(${[...ids]}::text[])
      ), todos AS MATERIALIZED (
        SELECT id, assigned_execution_id AS "executionId", title, status,
          issue_id AS "issueId", position, started_at AS "startedAt"
        FROM projects_run_tasks
        WHERE tenant_id = ${tenantId}
          AND assigned_execution_id IN (SELECT id FROM shown)
      ), claimed AS MATERIALIZED (
        SELECT id, execution_id, issue_id, started_at
        FROM projects_issue_claims
        WHERE tenant_id = ${tenantId} AND released_at IS NULL
          AND execution_id = ANY(${roots}::text[])
      ), work AS MATERIALIZED (
        SELECT e.id, e.assigned_issue_id, r.issue_id AS run_issue_id
        FROM projects_executions e
        JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
        WHERE e.tenant_id = ${tenantId} AND e.id = ANY(${agentIds}::text[])
      )`
  )
  const tasks = new Map<string, RecordTask[]>()
  for (const task of found.tasks) {
    const own = tasks.get(task.executionId)
    if (own) own.push(task)
    else tasks.set(task.executionId, [task])
  }
  const reports = new Map(found.reports.map((row) => [row.executionId, row.id]))
  const tools = new Map(found.tools.map((row) => [row.executionId, row]))
  const issues = new Map(found.issues.map((issue) => [issue.id, issue]))
  const work = new Map(found.work.map((row) => [row.id, row]))
  // The Issue an agent works on, as its own record picks it.
  const workOf = (agent: Card['agents'][number]): string[] => {
    const row = work.get(agent.id)
    const own = row
      ? [row.assignedIssueId, row.runIssueId]
      : [agent.launchIssueId]
    const id = own.find(
      (id) => id && issues.get(id)?.creatorActorId !== UNPLANNED_ACTOR_ID
    )
    return id ? [id] : []
  }
  return {
    issues,
    cardIssues: new Map(
      cards.map((card) => [
        card.rootId,
        [
          ...found.claims
            .filter((claim) => claim.executionId === card.rootId)
            .map((claim) => claim.issueId),
          ...card.agents.flatMap(workOf),
        ],
      ])
    ),
    sessions: new Map(
      found.sessions.map(({ binding, ...session }) => {
        const tool = tools.get(session.id)
        return [
          session.id,
          {
            ...bigints(session, [
              'createdAt',
              'startedAt',
              'finishedAt',
              'lastServerActivityAt',
              'lastMcpActivityAt',
              'lastRuntimeEventAt',
              'sessionActivityAt',
              'activityConfirmedAt',
            ]),
            binding:
              binding && bigints(binding, ['heartbeatAt', 'runtimeUpdatedAt']),
            tasks: tasks.get(session.id) ?? [],
            reportId: reports.get(session.id) ?? null,
            tool: tool
              ? { ...bigints(tool, ['startedAt']), endedAt: null }
              : null,
          } as RecordSession,
        ]
      })
    ),
  }
}

/** The machine each of the Executions runs on, for the `machine` filter. */
export async function machineIds(
  tx: Prisma.TransactionClient,
  tenantId: string,
  ids: readonly string[]
): Promise<Map<string, string>> {
  const rows = await tx.$queryRaw<{ id: string; machineId: string }[]>(
    Prisma.sql`SELECT execution_id AS id, machine_id AS "machineId"
      FROM projects_execution_runtime_bindings
      WHERE tenant_id = ${tenantId} AND execution_id = ANY(${[...ids]}::text[])
        AND machine_id IS NOT NULL`
  )
  return new Map(rows.map((row) => [row.id, row.machineId]))
}

export type TodoRow = {
  id: string
  agentId: string
  title: string
  status: string
  position: number
  startedAt: number | null
  completedAt: number | null
  updatedAt: number
}

export type ProjectRow = { id: string; key: string; name: string }
export type GoalRow = ProjectRow & { projectId: string }
export type BriefRow = { id: string; key: string; title: string }
export type ReportRow = {
  id: string
  status: string
  result: string | null
  title: string
  summary: string
  submittedAt: number
}

/** The related records of a page: each kind is read once, all in one statement. */
export async function relatedRows(
  tx: Prisma.TransactionClient,
  tenantId: string,
  wanted: {
    projectIds: readonly string[]
    goalIds: readonly string[]
    briefIds: readonly string[]
    reportIds: readonly string[]
    /** The sessions whose todos are asked for. */
    todoAgentIds: readonly string[]
    /** The most todos of each session; all of them when unset. */
    todosEach?: number
  }
) {
  const each = wanted.todosEach
    ? Prisma.sql`WHERE ranked.nth <= ${wanted.todosEach}`
    : Prisma.empty
  return readSections<{
    projects: ProjectRow
    goals: GoalRow
    briefs: BriefRow
    reports: ReportRow
    todos: TodoRow
  }>(tx, {
    projects: Prisma.sql`SELECT id, key, name FROM projects_projects
      WHERE tenant_id = ${tenantId} AND id = ANY(${[...wanted.projectIds]}::text[])`,
    goals: Prisma.sql`SELECT id, key, name, project_id AS "projectId"
      FROM projects_goals
      WHERE tenant_id = ${tenantId} AND id = ANY(${[...wanted.goalIds]}::text[])
        AND deleted_at IS NULL`,
    briefs: Prisma.sql`SELECT id, key, title FROM projects_briefs
      WHERE tenant_id = ${tenantId} AND id = ANY(${[...wanted.briefIds]}::text[])`,
    reports: Prisma.sql`SELECT id, status, result, title, summary,
        submitted_at AS "submittedAt"
      FROM projects_execution_reports
      WHERE tenant_id = ${tenantId} AND id = ANY(${[...wanted.reportIds]}::text[])`,
    todos: Prisma.sql`SELECT id, "agentId", title, status, position,
        "startedAt", "completedAt", "updatedAt"
      FROM (
        SELECT id, assigned_execution_id AS "agentId", title, status, position,
          started_at AS "startedAt", completed_at AS "completedAt",
          updated_at AS "updatedAt",
          row_number() OVER (PARTITION BY assigned_execution_id
            ORDER BY position, id) AS nth
        FROM projects_run_tasks
        WHERE tenant_id = ${tenantId}
          AND assigned_execution_id = ANY(${[...wanted.todoAgentIds]}::text[])
      ) ranked ${each}
      ORDER BY "agentId", position, id`,
  })
}

/**
 * Those of the given sessions and queued launches with a stored time at or after
 * `from`. Each table is looked up by the ids, never by the tenant's history. A
 * launch without an Execution is not found here: its time is in the queued
 * launches, which every live read holds.
 */
export async function changedIds(
  tx: Prisma.TransactionClient,
  tenantId: string,
  ids: readonly string[],
  from: bigint
): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const given = Prisma.sql`ANY(${[...ids]}::text[])`
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH shown AS MATERIALIZED (
      SELECT e.id, e.run_id, e.updated_at, e.created_at,
        e.last_server_activity_at, e.last_session_update_at,
        e.session_activity_at, e.finished_at
      FROM projects_executions e
      WHERE e.tenant_id = ${tenantId} AND e.id = ${given}
    )
    SELECT id FROM shown
    WHERE greatest(updated_at, created_at, last_server_activity_at,
      last_session_update_at, session_activity_at, finished_at) >= ${from}
    UNION SELECT s.id FROM shown s
      JOIN projects_runs r ON r.tenant_id = ${tenantId} AND r.id = s.run_id
      WHERE r.updated_at >= ${from}
    UNION SELECT execution_id FROM projects_execution_runtime_bindings
      WHERE tenant_id = ${tenantId} AND execution_id = ${given}
        AND greatest(heartbeat_at, runtime_updated_at) >= ${from}
    UNION SELECT execution_id FROM projects_execution_runtime_projections
      WHERE tenant_id = ${tenantId} AND execution_id = ${given}
        AND updated_at >= ${from}
    UNION SELECT assigned_execution_id FROM projects_run_tasks
      WHERE tenant_id = ${tenantId} AND assigned_execution_id = ${given}
        AND updated_at >= ${from}
    UNION SELECT s.id FROM shown s
      JOIN projects_run_dispatch_items d ON d.tenant_id = ${tenantId}
        AND d.run_id = s.run_id AND d.task_id = s.id
      WHERE d.updated_at >= ${from}
    UNION SELECT execution_id FROM projects_issue_claims
      WHERE tenant_id = ${tenantId} AND execution_id = ${given}
        AND updated_at >= ${from}
    UNION SELECT execution_id FROM projects_execution_reports
      WHERE tenant_id = ${tenantId} AND execution_id = ${given}
        AND updated_at >= ${from}`)
  return new Set(rows.map((row) => row.id))
}

/** A launch that left the queue before it had an Execution. */
export type EndedLaunch = {
  id: string
  parentId: string
  projectId: string
  createdAt: number
}

/**
 * The launches under the given sessions that left the queue at or after `from`
 * without an Execution. They are looked for in the Runs of those sessions, the
 * open Runs and the Runs written since, so that closed history is not read.
 */
export async function endedLaunches(
  tx: Prisma.TransactionClient,
  tenantId: string,
  parentIds: readonly string[],
  from: bigint
): Promise<EndedLaunch[]> {
  if (!parentIds.length) return []
  const parents = Prisma.sql`ANY(${[...parentIds]}::text[])`
  const rows = await tx.$queryRaw<EndedLaunch[]>(Prisma.sql`
    WITH runs AS MATERIALIZED (
      SELECT run_id AS id FROM projects_executions
        WHERE tenant_id = ${tenantId} AND id = ${parents}
      UNION SELECT id FROM projects_runs
        WHERE tenant_id = ${tenantId}
          AND status = ANY(${OPEN_RUN_STATUSES}::text[])
      UNION SELECT id FROM projects_runs
        WHERE tenant_id = ${tenantId} AND updated_at >= ${from}
    )
    SELECT DISTINCT ON (d.task_id) d.task_id AS id,
      d.parent_execution_id AS "parentId", r.project_id AS "projectId",
      d.created_at AS "createdAt"
    FROM runs
    CROSS JOIN LATERAL (SELECT * FROM projects_run_dispatch_items found
      WHERE found.tenant_id = ${tenantId} AND found.run_id = runs.id
      OFFSET 0) d
    JOIN projects_runs r ON r.tenant_id = ${tenantId} AND r.id = d.run_id
    WHERE d.updated_at >= ${from}
      AND d.state <> ALL(${OPEN_LAUNCH_STATES}::text[])
      AND d.parent_execution_id = ${parents}
      AND NOT EXISTS (SELECT 1 FROM projects_executions begun
        WHERE begun.tenant_id = ${tenantId} AND begun.id = d.task_id)
    ORDER BY d.task_id, d.created_at`)
  return rows.map((row) => ({ ...row, createdAt: Number(row.createdAt) }))
}
