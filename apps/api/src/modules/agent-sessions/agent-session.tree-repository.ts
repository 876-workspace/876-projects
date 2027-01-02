import {
  isWorkEvidenceKind,
  runtimeEventKindSchema,
} from '@876/projects/runtime/envelope'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  bigints,
  readSections,
  type SectionReader,
} from '../../db/json-sections.js'
import { TERMINAL_EXECUTION_STATUS_LIST } from '../delivery/delivery.lifecycle.js'
import {
  TOOL_ITEM_KINDS,
  type RuntimeEventInput,
  type RuntimeInputs,
  type RuntimeItemInput,
  type RuntimeProjectionInput,
  type SessionRow,
  type StatusRow,
} from './agent-session.mapper.js'
import {
  SESSION_LIST_LIMIT,
  type accessRequests,
  type reports,
} from './agent-session.repository.js'

const WORK_EVENT_KINDS =
  runtimeEventKindSchema.options.filter(isWorkEvidenceKind)

/** Lineage hops followed up or down; a deeper tree is cut, as it always was. */
const LINEAGE_HOPS = 10

/** Bounded on both sides, since Postgres expects few rows of such a range. */
export const withinHops = (hop: Prisma.Sql) =>
  Prisma.sql`${hop} BETWEEN 0 AND ${LINEAGE_HOPS - 1}`

/**
 * What places a session in its tree and tells whether it is live, without the
 * work it shows. `outlineRow` widens it to a SessionRow for the tree builder.
 */
type OutlineRecord = {
  id: string
  runId: string
  parentExecutionId: string | null
  delegationDepth: number
  briefId: string | null
  continuationOfExecutionId: string | null
  role: string
  status: string
  harnessKey: string | null
  sessionOutcome: string | null
  createdAt: number
  startedAt: number | null
  finishedAt: number | null
  lastServerActivityAt: number | null
  lastMcpActivityAt: number | null
  projectId: string
  runStatus: string
  provider: string | null
  authority: string | null
  boundHarness: string | null
  runtimeStatus: string | null
  heartbeatAt: number | null
  runtimeUpdatedAt: number | null
}

export type SessionOutline = {
  row: SessionRow
  lastMcpActivityAt: bigint | null
}

const outlineColumns = Prisma.sql`
  e.id, e.run_id AS "runId", e.parent_execution_id AS "parentExecutionId",
  e.delegation_depth AS "delegationDepth", e.brief_id AS "briefId",
  e.continuation_of_execution_id AS "continuationOfExecutionId",
  e.role, e.status, e.harness_key AS "harnessKey",
  e.session_outcome AS "sessionOutcome", e.created_at AS "createdAt",
  e.started_at AS "startedAt", e.finished_at AS "finishedAt",
  e.last_server_activity_at AS "lastServerActivityAt",
  p.last_mcp_activity_at AS "lastMcpActivityAt",
  r.project_id AS "projectId", r.status AS "runStatus",
  b.provider, b.authority, b.harness AS "boundHarness",
  b.runtime_status AS "runtimeStatus", b.heartbeat_at AS "heartbeatAt",
  b.runtime_updated_at AS "runtimeUpdatedAt"`
/**
 * The Executions of a tenant that match, looked up by index for each row of the
 * query before it. A plain join lets Postgres read the tenant's whole history,
 * because it overrates how many rows a recursive step returns.
 */
export const lookup = (tenantId: string, on: Prisma.Sql) => Prisma.sql`
  CROSS JOIN LATERAL (SELECT * FROM projects_executions found
    WHERE found.tenant_id = ${tenantId} AND ${on} OFFSET 0) e`
const outlineJoins = Prisma.sql`
  JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
  LEFT JOIN projects_execution_runtime_bindings b
    ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
  LEFT JOIN projects_execution_runtime_projections p
    ON p.tenant_id = e.tenant_id AND p.execution_id = e.id`

/** The same rows as `sessionExecution` in agent-session.repository.ts. */
export const isSessionExecution = Prisma.sql`(
  e.parent_execution_id IS NOT NULL
  OR EXISTS (SELECT 1 FROM projects_executions child
    WHERE child.tenant_id = e.tenant_id AND child.parent_execution_id = e.id)
  OR ((e.session_title IS NOT NULL OR e.started_at IS NOT NULL)
    AND EXISTS (SELECT 1 FROM projects_executions titled
      WHERE titled.tenant_id = e.tenant_id AND titled.run_id = e.run_id
        AND titled.session_title IS NOT NULL)))`

function outlineRow(tenantId: string, record: OutlineRecord): SessionOutline {
  const { projectId, runStatus, provider, authority, boundHarness } = record
  const { runtimeStatus } = record
  const at = bigints(record, [
    'createdAt',
    'startedAt',
    'finishedAt',
    'lastServerActivityAt',
    'lastMcpActivityAt',
    'heartbeatAt',
    'runtimeUpdatedAt',
  ])
  // An outline is only placed, dated and filtered. A session that is returned
  // is read in full by `sessionDetails`, so the work stays empty here.
  const issue = {
    id: '',
    identifier: '',
    title: '',
    goalId: null,
    goal: null,
    creatorActorId: null,
    completedAt: null,
    canceledAt: null,
  }
  return {
    lastMcpActivityAt: at.lastMcpActivityAt,
    row: {
      ...at,
      tenantId,
      run: {
        id: record.runId,
        title: '',
        projectId,
        status: runStatus,
        issue,
        steps: [],
      },
      assignedIssue: null,
      task: null,
      brief: null,
      assignedTasks: [],
      runtimeBinding: provider
        ? {
            provider,
            authority,
            harness: boundHarness,
            runtimeStatus,
            heartbeatAt: at.heartbeatAt,
            runtimeUpdatedAt: at.runtimeUpdatedAt,
          }
        : null,
    } as unknown as SessionRow,
  }
}

/**
 * Outlines of the sessions a listing chooses from: every open one plus those
 * that ended since `endedSince`, newest first and capped, then the ancestors
 * the cut left out. With no window, the newest SESSION_LIST_LIMIT rows.
 */
export async function listOutlines(
  tx: Prisma.TransactionClient,
  tenantId: string,
  options: { endedSince?: bigint; projectIds?: readonly string[] }
): Promise<SessionOutline[]> {
  const { endedSince, projectIds } = options
  const inProjects = projectIds
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM projects_runs scoped
        WHERE scoped.tenant_id = e.tenant_id AND scoped.id = e.run_id
          AND scoped.project_id = ANY(${[...projectIds]}::text[]))`
    : Prisma.empty
  const inWindow =
    endedSince === undefined
      ? Prisma.empty
      : Prisma.sql`AND (e.finished_at IS NULL OR e.finished_at >= ${endedSince})`
  const newestFirst =
    endedSince === undefined
      ? Prisma.sql`e.created_at DESC, e.id DESC`
      : Prisma.sql`e.finished_at DESC NULLS FIRST, e.created_at DESC, e.id DESC`
  const { listed } = await readSections<{ listed: OutlineRecord }>(
    tx,
    {
      listed: Prisma.sql`
        SELECT ${outlineColumns} FROM placed
        ${lookup(tenantId, Prisma.sql`found.id = placed.id`)}
        ${outlineJoins}
        ORDER BY placed.position NULLS LAST, e.created_at DESC, e.id DESC`,
    },
    // `isSessionExecution` as joins, which cost one pass over the tenant's
    // history instead of two lookups for each of its rows.
    Prisma.sql`WITH RECURSIVE candidates AS MATERIALIZED (
        SELECT e.id, e.run_id, e.parent_execution_id, e.session_title,
          e.started_at, e.finished_at, e.created_at
        FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} ${inProjects} ${inWindow}
      ), parents AS (
        SELECT DISTINCT child.parent_execution_id AS id FROM candidates e
        JOIN projects_executions child
          ON child.tenant_id = ${tenantId} AND child.parent_execution_id = e.id
        WHERE e.parent_execution_id IS NULL
      ), titled_runs AS (
        SELECT DISTINCT titled.run_id FROM candidates e
        JOIN projects_executions titled
          ON titled.tenant_id = ${tenantId} AND titled.run_id = e.run_id
        WHERE e.parent_execution_id IS NULL AND titled.session_title IS NOT NULL
      ), listed AS MATERIALIZED (
        SELECT e.id, e.parent_execution_id, row_number() OVER (ORDER BY ${newestFirst}) AS position
        FROM candidates e
        WHERE e.parent_execution_id IS NOT NULL
          OR e.id IN (SELECT id FROM parents)
          OR ((e.session_title IS NOT NULL OR e.started_at IS NOT NULL)
            AND e.run_id IN (SELECT run_id FROM titled_runs))
        ORDER BY ${newestFirst} LIMIT ${SESSION_LIST_LIMIT}
      ), ancestors AS (
        SELECT DISTINCT parent_execution_id AS id, 1 AS hop FROM listed
        WHERE parent_execution_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM listed known WHERE known.id = listed.parent_execution_id)
        UNION
        SELECT e.parent_execution_id, ancestors.hop + 1 FROM ancestors
        ${lookup(tenantId, Prisma.sql`found.id = ancestors.id`)}
        WHERE e.parent_execution_id IS NOT NULL AND ${withinHops(Prisma.sql`ancestors.hop`)}
      ), placed AS (
        SELECT id, position FROM listed
        UNION ALL
        SELECT DISTINCT id, NULL::bigint FROM ancestors
        WHERE NOT EXISTS (SELECT 1 FROM listed known WHERE known.id = ancestors.id)
      )`
  )
  return listed.map((record) => outlineRow(tenantId, record))
}

/** One Execution of a Brief, for its attempt number. */
export type BriefAttemptRow = {
  id: string
  briefId: string | null
  createdAt: number | bigint
  continuationOfExecutionId: string | null
}

/**
 * The CTEs `run_root` and `strays` of the Runs that `runs` selects: the session
 * each Run falls back to as a root, and the workers that hang under it.
 */
export const runRootsAndStrays = (tenantId: string, runs: Prisma.Sql) =>
  Prisma.sql`run_root AS (
        SELECT DISTINCT ON (e.run_id) e.id, e.run_id FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.run_id IN (${runs})
          AND e.parent_execution_id IS NULL AND e.delegation_depth = 0
          AND ${isSessionExecution}
        ORDER BY e.run_id, (e.finished_at IS NULL AND e.session_outcome IS NULL) DESC,
          coalesce(e.started_at, e.created_at), e.id
      ), strays AS (
        -- A worker whose parent is unknown hangs under its Run's root.
        SELECT e.id, e.run_id FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.run_id IN (${runs})
          AND e.parent_execution_id IS NULL AND e.delegation_depth <> 0
          AND ${isSessionExecution}
      )`

/**
 * Outlines around one session: its ancestors, its siblings, everything under
 * it and the session its Run falls back to as a root. `attempts` holds the
 * Executions that share a Brief with the session or one under it.
 */
export async function lineageOutlines(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
): Promise<{ outlines: SessionOutline[]; attempts: BriefAttemptRow[] }> {
  const { placed, attempts } = await readSections<{
    placed: OutlineRecord
    attempts: BriefAttemptRow
  }>(
    tx,
    {
      placed: Prisma.sql`
        SELECT ${outlineColumns} FROM (
          SELECT id FROM up UNION SELECT id FROM down UNION SELECT id FROM beside
          UNION SELECT id FROM run_root) placed
        ${lookup(tenantId, Prisma.sql`found.id = placed.id`)}
        ${outlineJoins}
        ORDER BY e.created_at, e.id`,
      attempts: Prisma.sql`
        SELECT e.id, e.brief_id AS "briefId", e.created_at AS "createdAt",
          e.continuation_of_execution_id AS "continuationOfExecutionId"
        FROM projects_executions e
        LEFT JOIN projects_executions parent
          ON parent.tenant_id = e.tenant_id AND parent.id = e.parent_execution_id
        WHERE e.tenant_id = ${tenantId} AND ${isSessionExecution}
          AND e.brief_id IN (
            SELECT own.brief_id FROM projects_executions own
            WHERE own.tenant_id = ${tenantId} AND own.id IN (SELECT id FROM down))
          AND (e.run_id = (SELECT run_id FROM self)
            OR parent.run_id = (SELECT run_id FROM self)
            OR e.id IN (SELECT id FROM down UNION SELECT id FROM beside))`,
    },
    Prisma.sql`WITH RECURSIVE self AS (
        SELECT e.id, e.run_id, e.parent_execution_id FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.id = ${id} AND ${isSessionExecution}
      ), up AS (
        SELECT id, run_id, parent_execution_id, 0 AS hop FROM self
        UNION
        SELECT e.id, e.run_id, e.parent_execution_id, up.hop + 1 FROM up
        ${lookup(tenantId, Prisma.sql`found.id = up.parent_execution_id`)}
        WHERE ${withinHops(Prisma.sql`up.hop`)}
      ), ${runRootsAndStrays(tenantId, Prisma.sql`SELECT run_id FROM up`)}, down AS (
        SELECT id, 0 AS hop FROM self
        UNION
        SELECT strays.id, 0 FROM strays JOIN self ON self.run_id = strays.run_id
        WHERE self.id IN (SELECT id FROM run_root)
        UNION
        SELECT e.id, down.hop + 1 FROM down
        ${lookup(tenantId, Prisma.sql`found.parent_execution_id = down.id`)}
        WHERE ${withinHops(Prisma.sql`down.hop`)}
      ), beside AS (
        SELECT e.id FROM projects_executions e JOIN self
          ON e.tenant_id = ${tenantId} AND e.parent_execution_id = self.parent_execution_id
        UNION
        SELECT e.id FROM projects_executions e
        WHERE e.tenant_id = ${tenantId} AND e.parent_execution_id IN (SELECT id FROM run_root)
          AND EXISTS (SELECT 1 FROM self JOIN strays ON strays.id = self.id)
        UNION
        SELECT strays.id FROM strays
      )`
  )
  return {
    outlines: placed.map((record) => outlineRow(tenantId, record)),
    attempts,
  }
}

/** Everything the status answer of one session reads, in one statement. */
export async function sessionStatus(
  tenantId: string,
  id: string
): Promise<StatusRow | null> {
  type Binding = NonNullable<SessionRow['runtimeBinding']>
  type Record = Omit<StatusRow, 'run' | 'runtimeBinding'> & {
    runStatus: string
    projectId: string
    heartbeatAt: bigint | null
    runtimeUpdatedAt: bigint | null
    binding: Omit<Binding, 'heartbeatAt' | 'runtimeUpdatedAt' | 'metadata'>
  }
  const [row] = await prisma.$queryRaw<Record[]>(Prisma.sql`
    SELECT e.id, e.run_id AS "runId", e.brief_id AS "briefId",
      CASE WHEN e.parent_execution_id IS NOT NULL OR e.delegation_depth = 0
        THEN e.parent_execution_id
        ELSE (SELECT e.id FROM projects_executions child
          JOIN projects_executions e
            ON e.tenant_id = child.tenant_id AND e.run_id = child.run_id
          WHERE child.tenant_id = ${tenantId} AND child.id = ${id}
            AND e.parent_execution_id IS NULL AND e.delegation_depth = 0
            AND ${isSessionExecution}
          ORDER BY (e.finished_at IS NULL AND e.session_outcome IS NULL) DESC,
            coalesce(e.started_at, e.created_at), e.id
          LIMIT 1)
      END AS "parentId",
      e.native_ref AS "nativeRef", e.status, e.role,
      e.session_outcome AS "sessionOutcome", e.session_stage AS "sessionStage",
      e.termination_reason AS "terminationReason",
      e.started_at AS "startedAt", e.created_at AS "createdAt",
      e.finished_at AS "finishedAt",
      e.last_server_activity_at AS "lastServerActivityAt",
      e.identity_sources AS "identitySources", e.harness_key AS "harnessKey",
      e.harness_version AS "harnessVersion", e.model_key AS "modelKey",
      e.raw_model_identifier AS "rawModelIdentifier",
      e.reasoning_effort AS "reasoningEffort",
      e.raw_reasoning_effort AS "rawReasoningEffort",
      r.status AS "runStatus", r.project_id AS "projectId",
      b.heartbeat_at AS "heartbeatAt",
      b.runtime_updated_at AS "runtimeUpdatedAt",
      CASE WHEN b.execution_id IS NOT NULL THEN json_build_object(
        'provider', b.provider, 'authority', b.authority, 'harness', b.harness,
        'model', b.model, 'reasoningEffort', b.reasoning_effort,
        'accessMode', b.access_mode, 'threadRef', b.thread_ref,
        'runRef', b.run_ref, 'machineId', b.machine_id, 'pid', b.pid,
        'pidStartTime', b.pid_start_time, 'runtimeStatus', b.runtime_status,
        'attemptNumber', b.attempt_number,
        'previousRuntimeBindingId', b.previous_runtime_binding_id,
        'restartReason', b.restart_reason) END AS binding,
      p.last_mcp_activity_at AS "lastMcpActivityAt",
      p.quota_exhausted_at AS "quotaExhaustedAt",
      p.quota_state_json AS "quotaStateJson",
      p.quota_exhausted_at IS NOT NULL AND EXISTS (
        SELECT 1 FROM projects_runtime_events v
        WHERE v.tenant_id = e.tenant_id AND v.execution_id = e.id
          AND v.occurred_at > p.quota_exhausted_at
          AND v.kind = ANY(${WORK_EVENT_KINDS}::text[])
      ) AS "workedSinceQuota",
      (SELECT json_build_object('title', t.title, 'status', t.status,
          'activeForm', t.active_form)
        FROM projects_run_tasks t
        WHERE t.tenant_id = e.tenant_id AND t.assigned_execution_id = e.id
          AND t.status IN ('in-progress', 'in_progress')
        ORDER BY t.position, t.id LIMIT 1) AS "openTask"
    FROM projects_executions e ${outlineJoins}
    WHERE e.tenant_id = ${tenantId} AND e.id = ${id} AND ${isSessionExecution}`)
  if (!row) return null
  const { runStatus, projectId, binding, ...session } = row
  const { heartbeatAt, runtimeUpdatedAt, ...own } = session
  return {
    ...own,
    run: { status: runStatus, projectId },
    runtimeBinding: binding && {
      ...binding,
      heartbeatAt,
      runtimeUpdatedAt,
      metadata: null,
    },
  }
}

type ReportRow = Awaited<ReturnType<typeof reports>>[number]
type AccessRequestRow = Awaited<ReturnType<typeof accessRequests>>[number]
type StageEventRow = {
  executionId: string
  metadata: { stage: Prisma.JsonValue }
  occurredAt: bigint
}

/** Everything the tree builder reads about the sessions it returns. */
export type SessionDetails = {
  rows: Map<string, SessionRow>
  telemetryLost: Set<string>
  reports: ReportRow[]
  accessRequests: AccessRequestRow[]
  stageEvents: StageEventRow[]
  runtimeInputs: Map<string, RuntimeInputs>
}

type Dated<Row, Key extends keyof Row> = {
  [Name in keyof Row]: Name extends Key
    ? Row[Name] extends bigint
      ? number
      : number | null
    : Row[Name]
}
type IssueRecord = {
  id: string
  identifier: string
  title: string
  goalId: string | null
  creatorActorId: string | null
  completedAt: bigint | null
  canceledAt: bigint | null
  goal: { name: string } | null
}
type RunRecord = { id: string; issueId: string }
type StepRow = SessionRow['run']['steps'][number]
type TaskRow = SessionRow['assignedTasks'][number]
type BindingRow = NonNullable<SessionRow['runtimeBinding']>
type StepDates = 'startedAt' | 'finishedAt' | 'createdAt' | 'updatedAt'
type ExecutionRecord = {
  id: string
  runId: string
  assignedIssueId: string | null
  taskId: string | null
  briefId: string | null
  createdAt: number
  startedAt: number | null
  finishedAt: number | null
  lastServerActivityAt: number | null
  lastSessionUpdateAt: number | null
  sessionActivityAt: number | null
  activityConfirmedAt: number | null
}
type ProjectionDates =
  | 'currentActivityAt'
  | 'lastRuntimeEventAt'
  | 'lastMcpActivityAt'
  | 'openTurnStartedAt'
  | 'approvalRequestedAt'
  | 'approvalDecidedAt'
  | 'quotaExhaustedAt'

/** The first of the named attributes that is a JSON number, as the mapper picks it. */
const numberAttribute = (...keys: string[]) =>
  Prisma.sql`CASE ${Prisma.join(
    keys.map(
      (key) =>
        Prisma.sql`WHEN jsonb_typeof(attributes->${key}::text) = 'number' THEN (attributes->>${key}::text)::numeric`
    ),
    ' '
  )} END`

const filePaths = Prisma.sql`CASE WHEN jsonb_typeof(attributes) = 'object'
  THEN coalesce(nullif(attributes->'filePaths', 'null'::jsonb), attributes->'file_paths') END`

/**
 * The full rows of `ids` and `contextIds`, and the work of `ids` alone.
 * Runtime items and events are rolled up in SQL to the few the session shows,
 * so the cost follows the sessions returned and not their event history.
 */
export async function sessionDetails(
  tx: Prisma.TransactionClient,
  tenantId: string,
  input: {
    ids: readonly string[]
    /** Sessions whose names decide the names of `ids`: siblings and parents. */
    contextIds?: readonly string[]
    timestamp: bigint
    telemetryLostSeconds: number
    /** Set by a reader that digests: silence decides `progressStatus`. */
    quietSeconds?: number
  },
  read: SectionReader = readSections
): Promise<SessionDetails> {
  const found = await read<{
    quiet: { id: string }
    executions: ExecutionRecord
    runs: RunRecord
    issues: IssueRecord
    steps: Dated<StepRow, StepDates>
    briefs: { id: string; key: string; title: string; stepId: string | null }
    tasks: { id: string; title: string }
    assignedTasks: Dated<TaskRow, 'updatedAt'>
    bindings: Dated<BindingRow, 'heartbeatAt' | 'runtimeUpdatedAt'> & {
      executionId: string
    }
    telemetryLost: { executionId: string }
    reports: Dated<ReportRow, 'submittedAt'>
    accessRequests: AccessRequestRow
    stageEvents: Dated<StageEventRow, 'occurredAt'>
    projections: Dated<RuntimeProjectionInput, ProjectionDates> & {
      executionId: string
    }
    openItems: Dated<RuntimeItemInput, 'startedAt'> & { executionId: string }
    events: Dated<RuntimeEventInput, 'occurredAt'> & {
      executionId: string
      receivedAt: number
    }
    files: { executionId: string; paths: string[] }
    callTokens: TokenRecord
    eventTokens: TokenRecord
  }>(
    tx,
    {
      // Read for a digest alone: time by itself turns `progressStatus`.
      quiet:
        input.quietSeconds === undefined
          ? Prisma.sql`SELECT NULL AS id WHERE false`
          : Prisma.sql`
        SELECT e.id FROM shown e
        WHERE e.detailed AND ${input.timestamp} - greatest(
          coalesce(e.started_at, e.created_at), e.last_session_update_at,
          (SELECT max(t.updated_at) FROM projects_run_tasks t
            WHERE t.tenant_id = ${tenantId} AND t.assigned_execution_id = e.id),
          (SELECT greatest(p.last_runtime_event_at, p.last_mcp_activity_at)
            FROM projects_execution_runtime_projections p
            WHERE p.tenant_id = ${tenantId} AND p.execution_id = e.id)
        ) >= ${input.quietSeconds}
        ORDER BY e.id`,
      executions: Prisma.sql`
        SELECT e.id, e.run_id AS "runId", e.parent_execution_id AS "parentExecutionId",
          e.launched_by_execution_id AS "launchedByExecutionId",
          e.delegation_depth AS "delegationDepth", e.role, e.status,
          e.assigned_issue_id AS "assignedIssueId", e.task_id AS "taskId",
          e.step_id AS "stepId", e.brief_id AS "briefId",
          e.continuation_of_execution_id AS "continuationOfExecutionId",
          e.session_title AS "sessionTitle", e.session_stage AS "sessionStage",
          e.session_note AS "sessionNote", e.session_outcome AS "sessionOutcome",
          e.session_activity_text AS "sessionActivityText",
          e.session_activity_kind AS "sessionActivityKind",
          e.session_activity_source AS "sessionActivitySource",
          e.session_activity_title AS "sessionActivityTitle",
          e.session_activity_at AS "sessionActivityAt",
          e.activity_confirmed_at AS "activityConfirmedAt",
          e.identity_sources AS "identitySources", e.harness_key AS "harnessKey",
          e.harness_version AS "harnessVersion", e.model_key AS "modelKey",
          e.raw_model_identifier AS "rawModelIdentifier",
          e.canonical_model_key AS "canonicalModelKey",
          e.reasoning_effort AS "reasoningEffort",
          e.raw_reasoning_effort AS "rawReasoningEffort",
          e.runtime_configuration AS "runtimeConfiguration",
          e.native_ref AS "nativeRef", e.termination_reason AS "terminationReason",
          e.report_summary AS "reportSummary", e.created_at AS "createdAt",
          e.started_at AS "startedAt", e.finished_at AS "finishedAt",
          e.last_server_activity_at AS "lastServerActivityAt",
          e.last_session_update_at AS "lastSessionUpdateAt"
        FROM shown e`,
      runs: Prisma.sql`
        SELECT id, title, status, project_id AS "projectId", issue_id AS "issueId"
        FROM projects_runs
        WHERE tenant_id = ${tenantId} AND id IN (SELECT run_id FROM shown)`,
      issues: Prisma.sql`
        SELECT i.id, i.identifier, i.title, i.goal_id AS "goalId",
          i.creator_actor_id AS "creatorActorId",
          i.completed_at AS "completedAt", i.canceled_at AS "canceledAt",
          CASE WHEN g.id IS NOT NULL THEN json_build_object('name', g.name) END AS goal
        FROM projects_issues i
        LEFT JOIN projects_goals g ON g.tenant_id = i.tenant_id AND g.id = i.goal_id
        WHERE i.tenant_id = ${tenantId} AND i.id IN (
          SELECT assigned_issue_id FROM shown WHERE assigned_issue_id IS NOT NULL
          UNION SELECT r.issue_id FROM projects_runs r
            WHERE r.tenant_id = ${tenantId} AND r.id IN (SELECT run_id FROM shown))`,
      // A root shows every step of its Run, a worker only its own or its Brief's.
      steps: Prisma.sql`
        SELECT id, tenant_id AS "tenantId", run_id AS "runId", key, title,
          description_markdown AS "descriptionMarkdown", status, kind,
          objective_markdown AS "objectiveMarkdown",
          completion_criteria AS "completionCriteria", source_ref AS "sourceRef",
          position, started_at AS "startedAt", finished_at AS "finishedAt",
          created_at AS "createdAt", updated_at AS "updatedAt"
        FROM projects_run_steps
        WHERE tenant_id = ${tenantId} AND (
          run_id IN (SELECT run_id FROM shown WHERE parent_execution_id IS NULL AND detailed)
          OR id IN (
            SELECT step_id FROM shown WHERE detailed
            UNION SELECT b.step_id FROM projects_briefs b
              WHERE b.tenant_id = ${tenantId}
                AND b.id IN (SELECT brief_id FROM shown WHERE detailed)))
        ORDER BY position`,
      briefs: Prisma.sql`
        SELECT id, key, title, step_id AS "stepId" FROM projects_briefs
        WHERE tenant_id = ${tenantId} AND id IN (SELECT brief_id FROM shown)`,
      tasks: Prisma.sql`
        SELECT id, title FROM projects_run_tasks
        WHERE tenant_id = ${tenantId} AND id IN (SELECT task_id FROM shown)`,
      assignedTasks: Prisma.sql`
        SELECT id, assigned_execution_id AS "assignedExecutionId", title, status,
          position, issue_id AS "issueId", active_form AS "activeForm",
          updated_at AS "updatedAt"
        FROM projects_run_tasks
        WHERE tenant_id = ${tenantId} AND assigned_execution_id IN (SELECT id FROM shown)
        ORDER BY position, id`,
      bindings: Prisma.sql`
        SELECT execution_id AS "executionId", provider, authority, harness, model,
          reasoning_effort AS "reasoningEffort", access_mode AS "accessMode",
          thread_ref AS "threadRef", run_ref AS "runRef", machine_id AS "machineId",
          pid, pid_start_time AS "pidStartTime", runtime_status AS "runtimeStatus",
          heartbeat_at AS "heartbeatAt", runtime_updated_at AS "runtimeUpdatedAt",
          attempt_number AS "attemptNumber",
          previous_runtime_binding_id AS "previousRuntimeBindingId",
          restart_reason AS "restartReason", metadata
        FROM projects_execution_runtime_bindings
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM shown)`,
      // Lost: at least one live observer promised events and all of those are silent.
      telemetryLost: Prisma.sql`
        SELECT b.execution_id AS "executionId"
        FROM projects_runtime_session_bindings b
        JOIN projects_runtime_observer_instances o
          ON o.tenant_id = b.tenant_id AND o.id = b.observer_instance_id
        WHERE b.tenant_id = ${tenantId} AND b.execution_id IN (SELECT id FROM returned)
          AND b.ended_at IS NULL AND coalesce(o.stopped_at, 0) = 0
          AND o.capabilities_json @> '[{"expected": true}]'::jsonb
        GROUP BY b.execution_id
        HAVING bool_and(${input.timestamp} - coalesce(o.last_heartbeat_at, o.started_at)
          >= ${input.telemetryLostSeconds})`,
      reports: Prisma.sql`
        SELECT DISTINCT ON (execution_id) id, execution_id AS "executionId", kind,
          status, result, title, summary, submitted_at AS "submittedAt"
        FROM projects_execution_reports
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM returned)
        ORDER BY execution_id, submitted_at DESC, sequence DESC, id DESC`,
      accessRequests: Prisma.sql`
        SELECT q.id, q.execution_id AS "executionId",
          q.parent_execution_id AS "parentExecutionId", q.issue_id AS "issueId",
          q.capability, q.reason, q.status,
          q.status = 'pending' AND NOT EXISTS (
            SELECT 1 FROM projects_delegation_tokens t
            WHERE t.tenant_id = q.tenant_id AND t.id = q.token_id
              AND t.revoked_at IS NULL AND t.expires_at > ${input.timestamp}
          ) AS "tokenExpired",
          q.status = 'pending' AND NOT EXISTS (
            SELECT 1 FROM projects_executions x
            WHERE x.tenant_id = q.tenant_id AND x.id = q.execution_id
              AND x.finished_at IS NULL AND x.session_outcome IS NULL
              AND x.status <> ALL(${[...TERMINAL_EXECUTION_STATUS_LIST]}::text[])
          ) AS "executionTerminal"
        FROM projects_delegation_access_requests q
        WHERE q.tenant_id = ${tenantId} AND (
          q.execution_id IN (SELECT id FROM returned)
          OR q.parent_execution_id IN (SELECT id FROM returned))
        ORDER BY q.created_at DESC, q.id DESC LIMIT 500`,
      stageEvents: Prisma.sql`
        SELECT execution_id AS "executionId",
          json_build_object('stage', metadata->'stage') AS metadata,
          occurred_at AS "occurredAt"
        FROM projects_delivery_events
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM returned)
          AND event_type = 'execution.stage-changed'
        ORDER BY CASE WHEN jsonb_typeof(metadata->'sequence') = 'number'
          THEN (metadata->>'sequence')::numeric ELSE 0 END, occurred_at, id`,
      projections: Prisma.sql`
        SELECT execution_id AS "executionId", observer_health AS "observerHealth",
          native_session_state AS "nativeSessionState",
          current_activity AS "currentActivity",
          current_activity_at AS "currentActivityAt",
          last_runtime_event_at AS "lastRuntimeEventAt",
          last_mcp_activity_at AS "lastMcpActivityAt",
          quota_state_json AS "quotaStateJson",
          open_turn_started_at AS "openTurnStartedAt",
          approval_requested_at AS "approvalRequestedAt",
          approval_decided_at AS "approvalDecidedAt",
          quota_exhausted_at AS "quotaExhaustedAt"
        FROM projects_execution_runtime_projections
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM returned)`,
      // The newest open tool and the newest open approval.
      openItems: Prisma.sql`
        SELECT DISTINCT ON (execution_id, kind = 'approval') id,
          execution_id AS "executionId", kind, title, status,
          started_at AS "startedAt", ended_at AS "endedAt",
          json_build_object('toolName', attributes->'toolName',
            'tool_name', attributes->'tool_name',
            'commandCategory', attributes->'commandCategory',
            'command_category', attributes->'command_category') AS "safeAttributesJson"
        FROM items
        WHERE ended_at IS NULL AND status NOT IN ('completed', 'failed')
          AND kind = ANY(${[...TOOL_ITEM_KINDS, 'approval']}::text[])
        ORDER BY execution_id, kind = 'approval', started_at DESC, id DESC`,
      // The newest event, the newest end and the newest proof of work.
      events: Prisma.sql`
        SELECT DISTINCT execution_id AS "executionId", kind,
          occurred_at AS "occurredAt", received_at AS "receivedAt", source, id,
          jsonb_build_object('provenance', attributes->'provenance',
            'endClass', attributes->'endClass') AS "safeAttributesJson"
        FROM (
          SELECT events.*,
            row_number() OVER newest AS nth,
            row_number() OVER (PARTITION BY execution_id, kind = 'session.ended'
              ORDER BY occurred_at DESC, received_at DESC, id DESC) AS nth_ended,
            row_number() OVER (PARTITION BY execution_id, kind = ANY(${WORK_EVENT_KINDS}::text[])
              ORDER BY occurred_at DESC, received_at DESC, id DESC) AS nth_work
          FROM events
          WINDOW newest AS (PARTITION BY execution_id
            ORDER BY occurred_at DESC, received_at DESC, id DESC)
        ) ranked
        WHERE nth = 1 OR (nth_ended = 1 AND kind = 'session.ended')
          OR (nth_work = 1 AND kind = ANY(${WORK_EVENT_KINDS}::text[]))`,
      // Every distinct path, the most recently touched first.
      files: Prisma.sql`
        SELECT "executionId", json_agg(path ORDER BY place) AS paths FROM (
          SELECT execution_id AS "executionId", path, min(place) AS place FROM (
            SELECT execution_id, path, row_number() OVER (PARTITION BY execution_id
              ORDER BY at DESC, origin, first_at DESC, second_at DESC, id DESC, nth) AS place
            FROM (
              SELECT execution_id, coalesce(ended_at, started_at) AS at, 0 AS origin,
                started_at AS first_at, 0::bigint AS second_at, id, ${filePaths} AS paths
              FROM items
              UNION ALL
              SELECT execution_id, occurred_at, 1, occurred_at, received_at, id, ${filePaths}
              FROM events
            ) touched
            CROSS JOIN LATERAL jsonb_array_elements(
              CASE WHEN jsonb_typeof(paths) = 'array' THEN paths ELSE '[]'::jsonb END
            ) WITH ORDINALITY entry(value, nth)
            CROSS JOIN LATERAL (SELECT value #>> '{}' AS path) named
            WHERE jsonb_typeof(value) = 'string' AND path <> ''
          ) ordered GROUP BY execution_id, path
        ) distinct_paths GROUP BY "executionId"`,
      callTokens: Prisma.sql`
        SELECT i.execution_id AS "executionId",
          bool_or(num_nonnulls(c.tokens_in, c.tokens_out, c.tokens_cached) > 0) AS used,
          coalesce(sum(c.tokens_in), 0) AS "tokensIn",
          coalesce(sum(c.tokens_out), 0) AS "tokensOut",
          coalesce(sum(c.tokens_cached), 0) AS "tokensCached"
        FROM items i
        JOIN projects_model_calls c ON c.tenant_id = ${tenantId} AND c.item_id = i.id
        GROUP BY i.execution_id`,
      eventTokens: Prisma.sql`
        SELECT execution_id AS "executionId",
          bool_or(num_nonnulls(tokens_in, tokens_out, tokens_cached) > 0) AS used,
          coalesce(sum(tokens_in), 0) AS "tokensIn",
          coalesce(sum(tokens_out), 0) AS "tokensOut",
          coalesce(sum(tokens_cached), 0) AS "tokensCached"
        FROM (
          SELECT execution_id,
            ${numberAttribute('tokensIn', 'inputTokens')} AS tokens_in,
            ${numberAttribute('tokensOut', 'outputTokens')} AS tokens_out,
            ${numberAttribute('tokensCached', 'cachedTokens', 'cacheReadTokens')} AS tokens_cached
          FROM events WHERE kind IN ('model.completed', 'model.failed')
        ) metered GROUP BY execution_id`,
    },
    Prisma.sql`WITH returned AS (
        SELECT unnest(${[...input.ids]}::text[]) AS id
      ), shown AS MATERIALIZED (
        SELECT e.*, e.id IN (SELECT id FROM returned) AS detailed
        FROM projects_executions e
        WHERE e.tenant_id = ${tenantId}
          AND e.id = ANY(${[...input.ids, ...(input.contextIds ?? [])]}::text[])
      ), items AS MATERIALIZED (
        SELECT id, execution_id, kind, title, status, started_at, ended_at,
          safe_attributes_json AS attributes
        FROM projects_execution_items
        WHERE tenant_id = ${tenantId} AND execution_id IN (SELECT id FROM returned)
      ), events AS MATERIALIZED (
        SELECT v.id, v.execution_id, v.kind, v.occurred_at, v.received_at, v.source,
          coalesce(nullif(v.safe_attributes_json, 'null'::jsonb), a.safe_attributes_json) AS attributes
        FROM projects_runtime_events v
        LEFT JOIN projects_runtime_event_payload_archive a
          ON a.tenant_id = v.tenant_id AND a.observer_instance_id = v.observer_instance_id
            AND a.source_event_id = v.source_event_id
        WHERE v.tenant_id = ${tenantId} AND v.execution_id IN (SELECT id FROM returned)
      )`
  )
  return {
    rows: joinRows(tenantId, found),
    telemetryLost: new Set(found.telemetryLost.map((row) => row.executionId)),
    reports: found.reports.map((row) =>
      bigints(row, ['submittedAt'])
    ) as ReportRow[],
    accessRequests: found.accessRequests,
    stageEvents: found.stageEvents.map((row) => bigints(row, ['occurredAt'])),
    runtimeInputs: joinRuntimeInputs(found),
  }
}

type TokenRecord = {
  executionId: string
  /** False when every record left all three counts empty. */
  used: boolean
  tokensIn: number
  tokensOut: number
  tokensCached: number
}

function joinRows(
  tenantId: string,
  found: {
    executions: ExecutionRecord[]
    runs: RunRecord[]
    issues: IssueRecord[]
    steps: Dated<StepRow, StepDates>[]
    briefs: { id: string }[]
    tasks: { id: string }[]
    assignedTasks: Dated<TaskRow, 'updatedAt'>[]
    bindings: (Dated<BindingRow, 'heartbeatAt' | 'runtimeUpdatedAt'> & {
      executionId: string
    })[]
  }
): Map<string, SessionRow> {
  const byId = <Row extends { id: string }>(rows: Row[]) =>
    new Map(rows.map((row) => [row.id, row]))
  const issues = byId(found.issues)
  const briefs = byId(found.briefs)
  const tasks = byId(found.tasks)
  const runs = new Map(
    found.runs.map((run) => [
      run.id,
      {
        ...run,
        issue: issues.get(run.issueId),
        steps: found.steps
          .filter((step) => step.runId === run.id)
          .map((step) =>
            bigints(step, ['startedAt', 'finishedAt', 'createdAt', 'updatedAt'])
          ),
      },
    ])
  )
  const bindings = new Map(
    found.bindings.map(({ executionId, ...binding }) => [
      executionId,
      bigints(binding, ['heartbeatAt', 'runtimeUpdatedAt']),
    ])
  )
  const assigned = new Map<string, unknown[]>()
  for (const task of found.assignedTasks) {
    const list = assigned.get(task.assignedExecutionId!) ?? []
    list.push(bigints(task, ['updatedAt']))
    assigned.set(task.assignedExecutionId!, list)
  }
  return new Map(
    found.executions.map((execution) => [
      execution.id,
      {
        ...bigints(execution, [
          'createdAt',
          'startedAt',
          'finishedAt',
          'lastServerActivityAt',
          'lastSessionUpdateAt',
          'sessionActivityAt',
          'activityConfirmedAt',
        ]),
        tenantId,
        run: runs.get(execution.runId),
        assignedIssue: execution.assignedIssueId
          ? (issues.get(execution.assignedIssueId) ?? null)
          : null,
        task: execution.taskId ? (tasks.get(execution.taskId) ?? null) : null,
        brief: execution.briefId
          ? (briefs.get(execution.briefId) ?? null)
          : null,
        runtimeBinding: bindings.get(execution.id) ?? null,
        assignedTasks: assigned.get(execution.id) ?? [],
      } as unknown as SessionRow,
    ])
  )
}

/**
 * The mapper reads lists of items and events. It gets the few that decide what
 * a session shows, plus one finished item with the rolled-up files and tokens.
 */
function joinRuntimeInputs(found: {
  projections: (Dated<RuntimeProjectionInput, ProjectionDates> & {
    executionId: string
  })[]
  openItems: (Dated<RuntimeItemInput, 'startedAt'> & { executionId: string })[]
  events: (Dated<RuntimeEventInput, 'occurredAt'> & {
    executionId: string
    receivedAt: number
  })[]
  files: { executionId: string; paths: string[] }[]
  callTokens: TokenRecord[]
  eventTokens: TokenRecord[]
}): Map<string, RuntimeInputs> {
  const inputs = new Map<
    string,
    {
      projection: RuntimeProjectionInput | null
      items: RuntimeItemInput[]
      events: RuntimeEventInput[]
    }
  >()
  const inputsOf = (executionId: string) => {
    const known = inputs.get(executionId)
    if (known) return known
    const created = { projection: null, items: [], events: [] }
    inputs.set(executionId, created)
    return created
  }
  for (const projection of found.projections)
    inputsOf(projection.executionId).projection = bigints(projection, [
      'currentActivityAt',
      'lastRuntimeEventAt',
      'lastMcpActivityAt',
      'openTurnStartedAt',
      'approvalRequestedAt',
      'approvalDecidedAt',
      'quotaExhaustedAt',
    ])
  for (const item of found.openItems)
    inputsOf(item.executionId).items.push(bigints(item, ['startedAt']))
  for (const event of found.events)
    inputsOf(event.executionId).events.push(
      bigints(event, ['occurredAt', 'receivedAt'])
    )
  const files = new Map(found.files.map((row) => [row.executionId, row.paths]))
  const tokens = new Map(
    // Model calls win over the tokens that events carry, even when empty.
    [...found.eventTokens, ...found.callTokens].map((row) => [
      row.executionId,
      row,
    ])
  )
  for (const executionId of new Set([...files.keys(), ...tokens.keys()])) {
    const used = tokens.get(executionId)
    inputsOf(executionId).items.push({
      id: '',
      kind: 'rollup',
      title: '',
      status: 'completed',
      startedAt: 0n,
      endedAt: 0n,
      safeAttributesJson: { filePaths: files.get(executionId) ?? [] },
      modelCall: used
        ? {
            tokensIn: used.used ? used.tokensIn : null,
            tokensOut: used.used ? used.tokensOut : null,
            tokensCached: used.used ? used.tokensCached : null,
          }
        : null,
    })
  }
  return inputs
}
