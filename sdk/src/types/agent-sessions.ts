import type { RunMilestone } from '../run-milestones.js'
import type { Run, RunStep, RunTask } from '../contracts.js'
import type { AgentEndReason, StoredEndReason } from '../agent-end-reason.js'
import type { AgentActivity, AgentActivityInput } from '../agent-activity.js'
import type { ObserverHealth } from '../runtime/display-state.js'
import type { EndClass } from '../runtime/tap.js'

/** Identifies the internal per-project bucket, never an assigned Issue. */
export const STANDING_SESSION_ACTOR_ID = 'agent-sessions:standing'

export const AGENT_SESSION_STAGES = [
  'planning',
  'implementing',
  'verifying',
  'reviewing',
  'blocked',
  'waiting',
] as const
export type AgentSessionStage = (typeof AGENT_SESSION_STAGES)[number]
export const AGENT_SESSION_OUTCOMES = [
  'completed',
  'failed',
  'canceled',
  'handed_off',
] as const
export type AgentSessionOutcome = (typeof AGENT_SESSION_OUTCOMES)[number]
export type AgentSessionState = 'active' | 'idle' | 'stalled' | 'ended'
export const AGENT_SESSION_ACTIVE_MS = 2 * 60_000
export const AGENT_SESSION_IDLE_MS = 15 * 60_000
/** How often the daemon refreshes a running process's heartbeat. */
export const AGENT_PROCESS_HEARTBEAT_MS = 5 * 60_000
/** A process heartbeat goes stale after two missed beats plus one minute. */
export const AGENT_PROCESS_STALE_MS = 2 * AGENT_PROCESS_HEARTBEAT_MS + 60_000
export const RUNTIME_STATUSES = [
  'pending',
  'starting',
  'connected',
  'running',
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
] as const
export type RuntimeStatus = (typeof RUNTIME_STATUSES)[number]
export const EXECUTION_RUNTIME_STATUSES = RUNTIME_STATUSES
export type ExecutionRuntimeStatus = RuntimeStatus
export const RUNTIME_AUTHORITIES = ['projects', 'external', 'observed'] as const
export type RuntimeAuthority = (typeof RUNTIME_AUTHORITIES)[number]
export const EXECUTION_RUNTIME_AUTHORITIES = RUNTIME_AUTHORITIES
export type ExecutionRuntimeAuthority = RuntimeAuthority
export type AgentIdentitySource = 'observed' | 'reported'
export type AgentSessionTaskStatus =
  'pending' | 'in_progress' | 'done' | 'skipped'

export interface AgentIdentityField {
  value: string | null
  source: AgentIdentitySource | null
}
export interface AgentSessionIdentity {
  harness: AgentIdentityField
  harnessVersion: AgentIdentityField
  model: AgentIdentityField
  /**
   * The catalog model `model` names: null when the catalog has none, absent
   * when the answer did not look it up.
   */
  catalogModel?: { key: string; name: string } | null
  reasoningEffort: AgentIdentityField
  role: string | null
  /** The agent type's name as stored at launch, such as "Writer"; null for an unknown role. */
  typeName: string | null
}
export interface AgentSessionTask {
  id: string
  title: string
  status: AgentSessionTaskStatus
  position: number
  issueId?: string
  workerExecutions?: RunTask['workerExecutions']
  workerStatus?: string | null
}
export interface AgentSession {
  accessRequests?: {
    id: string
    executionId: string
    issueId: string
    capability: string
    reason: string
    status: string
  }[]
  /** On a single-session read. A session list leaves it out. */
  runSteps?: RunStep[]
  milestones?: RunMilestone[]
  /** This Execution's own attempts: 1, then one more per restart of its process. */
  attempts?: Run['attempts']
  /** On a root only: every Execution's attempt on the Run, for relaunch history. */
  runAttempts?: Run['attempts']
  id: string
  rootId: string
  parentId: string | null
  depth: number
  /**
   * On a top-level session that was launched or moved to work on its own: the
   * session it came from, for information only. `title` is null when that
   * session has none or sits on another project.
   */
  launchedBy?: { sessionId: string; title: string | null } | null
  projectId: string
  /** Who started the session. Absent until the server reports it; the Agents page then assumes the viewer. */
  userId?: string | null
  userName?: string | null
  issueId: string
  issueKey: string | null
  /** True when the session's Issue is completed or canceled. */
  issueDone?: boolean
  /** True when the session's Run is on the project's standing no-Issue bucket. */
  unplanned?: boolean
  runId: string
  goalId: string | null
  /** Name of the Issue's Goal, when it has one. */
  goalName?: string | null
  title: string
  stage: AgentSessionStage
  executionStatus: string
  /** Recorded transitions in order; older sessions may have no recorded history. */
  stageHistory?: { stage: AgentSessionStage; at: string }[]
  state: AgentSessionState
  /** Server-derived progress and observer signal; independent of execution liveness. */
  progressStatus?: 'reported' | 'no_progress' | 'telemetry_lost' | 'unknown'
  outcome: AgentSessionOutcome | null
  /** Why the session ended, when the worker or supervisor recorded it. */
  endReason?: { reason: StoredEndReason; detail: string | null } | null
  /**
   * Ended before any real server activity (never connected, startup timeout,
   * auth or usage limit at startup): no activity signal, plan tasks or report.
   * The UI may collapse these.
   */
  launchFailed?: boolean
  summary: string | null
  note: string | null
  /** Latest sanitized "doing now" signal; absent when the harness reports none. */
  activity?: AgentActivity | null
  identity: AgentSessionIdentity
  assignment?: {
    task: { id: string; title: string } | null
    brief: { id: string; key?: string; title: string } | null
  }
  runtime?: {
    provider: string
    authority: string
    accessMode: string | null
    threadRef?: string | null
    runRef?: string | null
    machineId?: string | null
    pid?: number | null
    pidStartTime?: string | null
    /** Runtime attempt for this Execution; restarts increment it without a new Execution. */
    attemptNumber?: number
    previousRuntimeBindingId?: string | null
    restartReason?: string | null
    /** Daemon-written facts such as `resume` and `transcriptPath`. */
    metadata?: Record<string, unknown> | null
  } | null
  /** Live telemetry and activity summary folded from runtime projections, items, and events. */
  runtimeSummary?: AgentSessionRuntime
  processStatus?: RuntimeStatus | null
  processHeartbeatAt?: string | null
  processAuthority?: RuntimeAuthority | null
  briefId?: string | null
  briefKey?: string | null
  attempt?: number | null
  nativeRef?: string | null
  taskCounts: { total: number; done: number }
  currentTask: string | null
  tasks?: AgentSessionTask[]
  startedAt: string // ISO
  lastActivityAt: string | null // ISO
  endedAt: string | null // ISO
  changedPaths?: string[]
  releaseNotices?: {
    releaseUnitId: string
    unit: string
    fileCount: number
    required: boolean
    message: string
  }[]
  warnings?: {
    code: string
    message: string
    required: boolean
    unit?: string
    fileCount?: number
  }[]
  /** Latest written Execution Report; null when none was filed. */
  report?: AgentSessionReport | null
  children?: AgentSession[]
  /**
   * The list of this call was not stored, because the machine reports the list
   * of the tool. Links to Issues and workers were still saved.
   */
  todosIgnored?: boolean
}

/**
 * The state of one session, answered by the session read with `view=status`
 * for callers that poll it. Every field but the last two holds what the whole
 * session holds under the same name.
 */
export type AgentSessionStatus = {
  object: 'agent_session_status'
} & Pick<
  AgentSession,
  | 'id'
  | 'runId'
  | 'parentId'
  | 'projectId'
  | 'identity'
  | 'state'
  | 'executionStatus'
  | 'outcome'
  | 'stage'
  | 'currentTask'
  | 'lastActivityAt'
  | 'endedAt'
> &
  Required<
    Pick<
      AgentSession,
      | 'briefId'
      | 'nativeRef'
      | 'endReason'
      | 'processStatus'
      | 'processAuthority'
      | 'runtime'
    >
  > & {
    /** The usage limit the session waits on, or null. */
    quotaWait: { since: string; detail: string | null } | null
    /** Changes whenever any other field does. It is also the answer's ETag. */
    revision: string
  }

/** Live runtime observation summary exposed on an AgentSession. */
export interface AgentSessionRuntime {
  source: 'stream' | 'transcript' | 'hook' | 'process' | 't3' | 'rex' | 'none'
  observerHealth: ObserverHealth | null
  openTurnStartedAt: string | null
  currentTool: {
    name: string
    category: string | null
    startedAt: string
  } | null
  /** `count` is null when no observer reports this session's tool. */
  filesTouched: { count: number | null; recent: string[] }
  tokens: { in: number; out: number; cached: number } | null
  lastActivityAt: string | null
  waiting: {
    reason: 'host-busy' | 'quota' | 'approval' | 'input' | 'delegating'
    since: string
    detail: string | null
  } | null
  endClass: EndClass | null
}
export interface AgentSessionReport {
  id: string
  status: string // final | partial
  result: string | null
  title: string
  summary?: string | null
  submittedAt: string // ISO
  /** 876 wrote it for a worker that filed none. */
  synthetic?: boolean
}

/** End reasons that mean the harness never got going. */
const STARTUP_END_REASONS: readonly StoredEndReason[] = [
  'startup-timeout',
  'command-not-accepted',
  'startup-failed',
  'usage-limit',
  'auth',
  'permission-denied',
]
/**
 * Pure; used by API and UI. A failed launch ended without a completed outcome,
 * without any activity signal, plan task or report, and either never touched
 * the server or ended for a startup reason.
 */
export function isFailedLaunch(input: {
  ended: boolean
  outcome: AgentSessionOutcome | null
  reason: StoredEndReason | null
  hasServerActivity: boolean
  hasWork: boolean
}): boolean {
  if (!input.ended || input.outcome === 'completed' || input.hasWork)
    return false
  return (
    !input.hasServerActivity ||
    (input.reason !== null && STARTUP_END_REASONS.includes(input.reason))
  )
}

const TERMINAL_RUNTIME_STATUSES: readonly RuntimeStatus[] = [
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
]
const LIVE_RUNTIME_STATUSES: readonly RuntimeStatus[] = [
  'starting',
  'connected',
  'running',
]

/** Pure; used by API and UI. ended if outcome/finishedAt or terminal process; else by process heartbeat and lastActivityAt age. */
export function agentSessionState(
  input: {
    endedAt: string | null
    lastActivityAt: string | null
    startedAt: string
    process?: { status: RuntimeStatus; heartbeatAt: string | null } | null
  },
  now = Date.now()
): AgentSessionState {
  if (input.endedAt) return 'ended'
  const process = input.process
  if (process && TERMINAL_RUNTIME_STATUSES.includes(process.status))
    return 'ended'
  const age = now - Date.parse(input.lastActivityAt ?? input.startedAt)
  if (
    process &&
    LIVE_RUNTIME_STATUSES.includes(process.status) &&
    process.heartbeatAt !== null &&
    now - Date.parse(process.heartbeatAt) < AGENT_PROCESS_STALE_MS
  ) {
    return age < AGENT_SESSION_ACTIVE_MS ? 'active' : 'idle'
  }
  // A process the owner watches but no longer confirms is not trusted as live,
  // however recent the last tool activity was.
  if (
    process &&
    LIVE_RUNTIME_STATUSES.includes(process.status) &&
    process.heartbeatAt !== null
  )
    return 'stalled'
  if (age < AGENT_SESSION_ACTIVE_MS) return 'active'
  return age < AGENT_SESSION_IDLE_MS ? 'idle' : 'stalled'
}

/** Whether this execution represents an agent that is live now. */
export function isActiveAgentSession(
  session: AgentSession,
  now = Date.now()
): boolean {
  if (
    session.executionStatus !== 'running' ||
    session.state === 'ended' ||
    session.outcome ||
    session.processStatus === 'pending'
  )
    return false
  const state = agentSessionState(
    {
      endedAt: session.endedAt,
      startedAt: session.startedAt,
      lastActivityAt: session.lastActivityAt,
      process: session.processStatus
        ? {
            status: session.processStatus,
            heartbeatAt: session.processHeartbeatAt ?? null,
          }
        : null,
    },
    now
  )
  return state === 'active' || state === 'idle'
}

export type AgentSessionParentInput =
  { sessionId: string } | { nativeRef: string }

export interface StartAgentSessionInput {
  title: string // ≤ 200 chars
  plan?: string[] // ≤ 50 steps, each ≤ 300 chars → RunTasks (pending)
  /** Plan steps with statuses (kept as given); used instead of `plan` when both are sent. */
  tasks?: { title: string; status: AgentSessionTaskStatus }[]
  stage?: AgentSessionStage // default 'implementing'
  projectId?: string
  projectKey?: string // either; required for a root session
  issueKey?: string // ONLY when the user explicitly names existing work; otherwise a new Issue is always created
  goalId?: string // goal id; links the new Issue
  parent?: AgentSessionParentInput // child session: nests under parent
  nativeRef?: string // <harness>:<nativeSessionId>[#<agentId>]
  briefId?: string // starts child as an attempt on this Brief
  /** Hooks: join the standing "Agent sessions without an Issue" Issue and never move a session off its own Issue. */
  unplanned?: boolean
  summary?: string // optional Issue description lead
  threadRef?: string
  runRef?: string
  t3Thread?: boolean
  machineId?: string
  pid?: number
  pidStartTime?: string
  /** Harness account that runs the session; shown on its Issue claim. */
  accountLabel?: string
  /** Name teammates see on this session's Issue claim. */
  holderName?: string
  /** Path globs this session will change; a live claim with an overlapping scope on the same repository and branch is refused (SCOPE_CONFLICT). */
  scope?: string[]
  repository?: string
  branch?: string
  /** Share an Issue another Run has claimed: the same delivery, a reviewer or a fix pass. Without it the start fails with ISSUE_CLAIMED. */
  join?: boolean
  identity?: {
    harness?: string
    harnessVersion?: string
    model?: string
    reasoningEffort?: string
    role?: string
    source?: AgentIdentitySource // default 'reported'
  }
}
export interface UpdateAgentSessionInput {
  title?: string // ≤ 200 chars; session display title
  stage?: AgentSessionStage
  note?: string // ≤ 1000
  /** Overwrites the single current activity; text is sanitized again server-side. */
  activity?: AgentActivityInput
  tasks?: {
    title: string
    status: AgentSessionTaskStatus
    issueId?: string
    workerExecutionIds?: string[]
  }[] // full replacement; match existing by normalized title to keep ids; omitted links are preserved, [] detaches
  identity?: StartAgentSessionInput['identity'] // an 'observed' value always overwrites 'reported'; never the reverse
  /** The native hook's originating conversation, verified against the Execution. */
  identityNativeRef?: string
  identityNativePid?: number
  /**
   * Re-parents this live session under another live session of the same
   * project, or with `null` moves it and its workers to the top level
   * (lineage only; Run membership is unchanged). Refused for delegated worker
   * credentials and for cycles.
   */
  parentId?: string | null
  /** Moves an open root session on the standing no-Issue bucket to this Issue's Run. */
  issueKey?: string
  /** Target project id when moving an unplanned root session off the no-Issue bucket. */
  projectId?: string
  /** Target project key when moving an unplanned root session off the no-Issue bucket. */
  projectKey?: string
  /** Goal key or id; fills the target Issue's empty Goal when moving. */
  goalId?: string
  /** Share an Issue another Run has claimed when moving to it. */
  join?: boolean
}
export interface EndAgentSessionInput {
  outcome: AgentSessionOutcome
  summary: string /* ≤ 2000 */
  endReason?: AgentEndReason
  /** Short sentence; sanitized and capped by the server. */
  endDetail?: string
  changedPaths?: string[] // ≤ 500 paths, each ≤ 500 chars
  acknowledgements?: { childId: string; reason: string }[]
}

/** Latest direct attempt per issue that has not completed successfully. */
export function unfinishedChildren(session: AgentSession): AgentSession[] {
  const latest = new Map<string, AgentSession>()
  const numbers = new Map(
    (session.attempts ?? []).map((attempt) => [
      attempt.executionId,
      attempt.number,
    ])
  )
  for (const child of session.children ?? []) {
    // A launch that never got going left no work behind.
    if (child.launchFailed) continue
    const previous = latest.get(child.issueId)
    if (
      !previous ||
      (numbers.get(child.id) ?? 0) > (numbers.get(previous.id) ?? 0) ||
      ((numbers.get(child.id) ?? 0) === (numbers.get(previous.id) ?? 0) &&
        (child.startedAt > previous.startedAt ||
          (child.startedAt === previous.startedAt && child.id > previous.id)))
    )
      latest.set(child.issueId, child)
  }
  return [...latest.values()].filter(
    (child) =>
      child.stage === 'blocked' ||
      child.outcome === 'failed' ||
      child.outcome === 'handed_off' ||
      child.outcome === 'canceled' ||
      child.report?.status !== 'final' ||
      child.report.result !== 'completed'
  )
}
export interface ListAgentSessionsQuery {
  rootId?: string
  parentId?: string
  projectId?: string
  state?: 'live' | 'ended' | 'all' // live = active|idle; stalled remains in all/history
  harness?: string
  limit?: number // roots; default 50, max 200
}
export interface AgentSessionStartResult {
  session: AgentSession
  url: string // app link to the Agents page focused on this session
  workerBrief: string // ≤ 600 chars; reusable template for roots
}
