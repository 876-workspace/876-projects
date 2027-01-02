/**
 * Row to live record, pure. The formats and limits are those of
 * `@876/projects/contracts`.
 */
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import {
  compareLiveAgents,
  compareLiveOrchestrators,
  LIVE_TEXT,
  liveText,
  UNTITLED_WORK,
  type AgentActivityKind,
  type AgentActivitySource,
  type AgentSessionOutcome,
  type AgentSessionStage,
  type LiveAgentCounts,
  type LiveAgentPreview,
  type LiveAgent,
  type LiveBrief,
  type LiveGoal,
  type LiveHealth,
  type LiveIssue,
  type LiveList,
  type LiveOrchestrator,
  type LiveProject,
  type LiveReport,
  type LiveState,
  type LiveTodo,
  type LiveUser,
} from '@876/projects/contracts'
import {
  endedWithRun,
  TERMINAL_EXECUTION_STATUS_LIST,
  UNPLANNED_ACTOR_ID,
} from '../delivery/delivery.lifecycle.js'
import {
  liveActivity,
  resolveCurrentTool,
  sessionIdentity,
  sessionPresence,
  taskStatus,
  titleCandidates,
  type PresenceRow,
  type SessionRow,
} from './agent-session.mapper.js'
import type {
  QueuedLaunch,
  RecordIssue,
  RecordSession,
  TodoRow,
} from './live-record.repository.js'

/** The most Issues an orchestrator names. */
const ISSUE_LIMIT = 5

const seconds = (value: bigint | number | null | undefined) =>
  value == null ? null : Number(value)
const iso = (value: bigint | number | null) =>
  value == null ? null : new Date(Number(value) * 1000).toISOString()

/** The columns that decide the state of a session. */
export type StateColumns = {
  sessionOutcome: string | null
  status: string
  finishedAt: bigint | number | null
  runStatus: string
  runtimeStatus: string | null
  heartbeatAt?: bigint | number | null
  runtimeUpdatedAt?: bigint | number | null
}

const FINISHED_STATUSES: readonly string[] = ['completed', 'canceled']

/**
 * The one state of a session: the first rule that matches wins (D03). The
 * counts of level 1 repeat these rules in SQL.
 */
export function liveState(
  columns: StateColumns,
  /** The moment the process is judged at, in milliseconds. */
  now = Date.now()
): LiveState {
  const { sessionOutcome, status, finishedAt, runStatus } = columns
  if (sessionOutcome !== null)
    return sessionOutcome === 'failed' ? 'failed' : 'finished'
  if (FINISHED_STATUSES.includes(status)) return 'finished'
  if (
    (TERMINAL_EXECUTION_STATUS_LIST as readonly string[]).includes(status) ||
    finishedAt !== null
  )
    return 'failed'
  if (endedWithRun(runStatus, columns, now))
    return runStatus === 'failed' ? 'failed' : 'finished'
  if (status === 'queued' || columns.runtimeStatus === 'pending')
    return 'queued'
  return 'running'
}

function liveOutcome(
  session: Pick<RecordSession, 'sessionOutcome' | 'status'>
): AgentSessionOutcome | null {
  if (session.sessionOutcome !== null)
    return session.sessionOutcome as AgentSessionOutcome
  if (session.status === 'completed') return 'completed'
  return session.status === 'canceled' ? 'canceled' : null
}

export function liveCounts(states: Iterable<LiveState>): LiveAgentCounts {
  const counts = { queued: 0, running: 0, finished: 0, failed: 0, total: 0 }
  for (const state of states) {
    counts[state]++
    counts.total++
  }
  return counts
}

/** Where a list was read, for `changes`: the server's time in Unix seconds. */
export const liveCursor = (at: number) =>
  `lc_${Buffer.from(String(at)).toString('base64url')}`

/** The time a cursor holds, in Unix seconds; null when it is not a cursor. */
export function readLiveCursor(cursor: string): number | null {
  const encoded = /^lc_([A-Za-z0-9_-]+)$/.exec(cursor)?.[1]
  const text = encoded ? Buffer.from(encoded, 'base64url').toString() : ''
  return /^\d{1,12}$/.test(text) ? Number(text) : null
}

// A process that was seen to exit, with no end recorded yet, is stalled.
const shownHealth = (
  state: ReturnType<typeof sessionPresence>['state']
): LiveHealth => (state === 'ended' ? 'stalled' : state)

/** The health a running session has at a moment, in milliseconds. */
export const liveHealth = (
  row: PresenceRow,
  lastMcpActivityAt: bigint | null,
  now: number
): LiveHealth => shownHealth(sessionPresence(row, lastMcpActivityAt, now).state)

/** What places a session in a list. */
export type Ordered = {
  id: string
  state: LiveState
  startedAt: number | null
  createdAt: number
}

// A session that has not begun is placed by the time it was made.
const ordered = ({ id, state, startedAt, createdAt }: Ordered) => ({
  id,
  state,
  started_at: startedAt ?? createdAt,
})

/** Newest start first, then the id, so that activity does not move a page. */
export const newestFirst = (a: Ordered, b: Ordered) =>
  compareLiveOrchestrators(ordered(a), ordered(b))

/** The order of the agents of an orchestrator. */
export const agentOrder = (a: Ordered, b: Ordered) =>
  compareLiveAgents(ordered(a), ordered(b))

/** One session of a live view, with what its viewer may see of it. */
export type RecordSource = {
  id: string
  /** Null for a launch that has no Execution yet. */
  session: RecordSession | null
  /** The open queue request, while the session has not begun. */
  launch: QueuedLaunch | null
  state: LiveState
  projectId: string
  /** The person it works for. */
  owner: string | null
  account: string | null
  /** Whether the viewer may see the machine, account and queue detail. */
  detail: boolean
  counts: LiveAgentCounts
  /** Of an orchestrator only. */
  preview?: LiveAgentPreview[]
  issues: ReadonlyMap<string, RecordIssue>
  /** Of an orchestrator: the Issues it claims, then those of its agents. */
  cardIssues?: readonly string[]
  /** Unset when the viewer reads every Project. */
  readable?: ReadonlySet<string>
  /** The moment liveness is judged at, in milliseconds. */
  now: number
}

/** A session may name a real Issue, in a Project the viewer reads. */
export const mayShowIssue = (
  issue: Pick<RecordIssue, 'creatorActorId' | 'projectId'>,
  /** Unset when the viewer reads every Project. */
  readable: ReadonlySet<string> | undefined
): boolean =>
  issue.creatorActorId !== UNPLANNED_ACTOR_ID &&
  (!readable || (issue.projectId !== null && readable.has(issue.projectId)))

/** An Issue a record may name. */
function shownIssue(
  source: RecordSource,
  id: string | null | undefined
): RecordIssue | null {
  const issue = id ? source.issues.get(id) : undefined
  return issue && mayShowIssue(issue, source.readable) ? issue : null
}

/**
 * The Issue the session works on, as `mapSession` picks it: the assigned one,
 * else the Run's. The standing Issue of sessions without one is no Issue.
 */
function ownIssue(source: RecordSource): RecordIssue | null {
  const ids = source.session
    ? [source.session.assignedIssueId, source.session.runIssueId]
    : [source.launch!.issueId]
  for (const id of ids) {
    const issue = id ? source.issues.get(id) : undefined
    if (issue && issue.creatorActorId !== UNPLANNED_ACTOR_ID) return issue
  }
  return null
}

/** An agent without an Issue of its own shows its parent's only while open. */
function agentIssue(source: RecordSource): RecordIssue | null {
  const own = ownIssue(source)
  const inherited = source.session && !source.session.assignedIssueId
  return inherited && own?.closed ? null : own
}

function title(source: RecordSource): string {
  const { session, launch } = source
  if (!session)
    return liveText(
      launch?.briefTitle?.trim() || UNTITLED_WORK,
      LIVE_TEXT.title
    )
  const named = (id: string | null) => {
    const issue = shownIssue(source, id)
    return issue ? { title: issue.title } : null
  }
  const row = {
    parentExecutionId: session.parentExecutionId,
    sessionTitle: session.sessionTitle,
    nativeRef: session.nativeRef,
    role: session.role,
    harnessKey: session.harnessKey,
    modelKey: session.modelKey,
    rawModelIdentifier: session.rawModelIdentifier,
    brief: session.briefTitle ? { title: session.briefTitle } : null,
    run: {
      title: session.runTitle,
      issue: named(session.runIssueId) ?? { title: '' },
    },
    assignedIssue: named(session.assignedIssueId),
    task: session.taskTitle ? { title: session.taskTitle } : null,
    assignedTasks: session.tasks,
  } as unknown as SessionRow
  const parent = {
    id: session.parentExecutionId,
    sessionTitle: session.parentTitle,
    run: { title: session.parentRunTitle },
  } as unknown as SessionRow
  return liveText(titleCandidates(row, [parent])[0]!, LIVE_TEXT.title)
}

/** Health, activity and last activity, from the Execution's own signals. */
function signals(source: RecordSource) {
  const { session, state } = source
  if (!session) return { health: null, activity: null, lastActiveAt: null }
  const presence = sessionPresence(
    {
      startedAt: session.startedAt,
      createdAt: session.createdAt,
      finishedAt: session.finishedAt,
      sessionOutcome: session.sessionOutcome,
      lastServerActivityAt: session.lastServerActivityAt,
      run: { status: session.runStatus },
      runtimeBinding: session.binding,
    },
    session.lastMcpActivityAt,
    source.now
  )
  const shown = shownHealth(presence.state)
  const health: LiveHealth | null = state === 'running' ? shown : null
  const lastActiveAt = seconds(presence.latestServerActivity)
  if (state !== 'running' && state !== 'queued')
    return { health, activity: null, lastActiveAt }
  const signal = [
    session.lastRuntimeEventAt,
    presence.latestServerActivity,
  ].reduce<bigint | null>(
    (max, at) => (at === null ? max : max === null || at > max ? at : max),
    null
  )
  const activity = liveActivity(
    session.sessionActivityText &&
      session.sessionActivityKind &&
      session.sessionActivitySource &&
      session.sessionActivityAt !== null
      ? {
          text: session.sessionActivityText,
          kind: session.sessionActivityKind as AgentActivityKind,
          source: session.sessionActivitySource as AgentActivitySource,
          at: iso(session.sessionActivityAt)!,
          title: null,
        }
      : null,
    presence.state,
    {
      currentTool: resolveCurrentTool(session.tool ? [session.tool] : []),
      workSignalAt: iso(signal),
      confirmedAt: iso(session.activityConfirmedAt),
      now: source.now,
    }
  )
  return {
    health,
    activity: activity && {
      text: liveText(activity.text, LIVE_TEXT.activity),
      kind: activity.kind,
      at: Math.floor(Date.parse(activity.at) / 1000),
    },
    lastActiveAt,
  }
}

function supportsNativeTodos(harness: string | null): boolean {
  if (!harness) return false
  return ['claude', 'codex', 'agy', 'cursor', 'opencode', 'gemini'].includes(
    launchHarnessId(harness) ?? harness
  )
}

/** The fields both kinds of record hold. */
function shared(source: RecordSource) {
  const { session, launch, state, detail } = source
  const identity = session
    ? sessionIdentity({
        identitySources: session.identitySources,
        harnessKey: session.harnessKey,
        harnessVersion: null,
        rawModelIdentifier: session.rawModelIdentifier,
        modelKey: session.modelKey,
        rawReasoningEffort: session.rawReasoningEffort,
        reasoningEffort: session.reasoningEffort,
        role: session.role,
        runtimeBinding: session.binding,
      })
    : null
  const { health, activity, lastActiveAt } = signals(source)
  const tasks = session?.tasks ?? []
  const harness = identity?.harness.value ?? null
  const todoState: LiveAgent['todo_state'] = tasks.length
    ? 'synced'
    : supportsNativeTodos(harness)
      ? 'none'
      : 'unsupported'
  // The one started last; of equal starts, the later entry.
  const current = tasks
    .filter((task) => taskStatus(task.status) === 'in_progress')
    .sort((a, b) => Number(a.startedAt ?? 0) - Number(b.startedAt ?? 0))
    .at(-1)
  return {
    id: source.id,
    title: title(source),
    state,
    health,
    outcome: session ? liveOutcome(session) : null,
    stage: (session
      ? (session.sessionStage ?? 'implementing')
      : 'planning') as AgentSessionStage,
    project: source.projectId,
    run: session?.runId ?? launch!.runId,
    user: source.owner,
    harness,
    model: identity?.model.value ?? null,
    effort: identity?.reasoningEffort.value ?? null,
    ...(detail
      ? {
          machine: session?.binding?.machineId ?? launch?.machineId ?? null,
          account: source.account,
        }
      : {}),
    agent_counts: source.counts,
    todo_state: todoState,
    todo_counts: {
      done: tasks.filter((task) => taskStatus(task.status) === 'done').length,
      total: tasks.length,
    },
    current_todo: current
      ? { id: current.id, title: liveText(current.title, LIVE_TEXT.title) }
      : null,
    activity,
    started_at: state === 'queued' ? null : seconds(session?.startedAt),
    last_active_at: lastActiveAt,
    ended_at: seconds(session?.finishedAt),
  }
}

/** Its open Issue, the ones it claims and those of its working agents (D04). */
export function orchestratorRecord(source: RecordSource): LiveOrchestrator {
  const own = ownIssue(source)
  const issues = [...new Set([own?.id, ...(source.cardIssues ?? [])])]
    .flatMap((id) => shownIssue(source, id) ?? [])
    .filter((issue) => !issue.closed)
    .slice(0, ISSUE_LIMIT)
  const record = shared(source)
  return {
    object: 'live.orchestrator',
    ...record,
    // Without an Issue to name, the card says what is being done now.
    title: (!issues.length && record.current_todo?.title) || record.title,
    goal: own?.goalId ?? null,
    issues: issues.map((issue) => issue.id),
    issue_keys: issues.map((issue) => issue.identifier),
    agent_preview: source.preview ?? [],
  }
}

export function agentRecord(
  source: RecordSource,
  place: { parent: string; orchestrator: string }
): LiveAgent {
  const { session, launch, state } = source
  const own = agentIssue(source)
  return {
    object: 'live.agent',
    ...shared(source),
    parent: place.parent,
    orchestrator: place.orchestrator,
    issue: own?.id ?? null,
    // The key of a hidden Project's Issue names that Project, so only the id stays.
    issue_key: shownIssue(source, own?.id)?.identifier ?? null,
    brief: session ? session.briefId : launch!.briefId,
    role: session?.role || null,
    queue:
      state === 'queued'
        ? {
            reason: launch?.reasonCode ?? null,
            ...(source.detail
              ? {
                  detail: launch?.reasonDetail
                    ? liveText(launch.reasonDetail, LIVE_TEXT.queueDetail)
                    : null,
                }
              : {}),
            since: launch?.createdAt ?? Number(session!.createdAt),
          }
        : null,
    report: session?.reportId ?? null,
  }
}

export function liveTodo(row: TodoRow): LiveTodo {
  const status = taskStatus(row.status)
  return {
    object: 'live.todo',
    id: row.id,
    agent: row.agentId,
    title: liveText(row.title, LIVE_TEXT.todoTitle),
    status,
    done: status === 'done',
    position: row.position,
    started_at: seconds(row.startedAt),
    completed_at: seconds(row.completedAt),
    updated_at: Number(row.updatedAt),
  }
}

/** The related records a viewer may read; an id that is not here stays an id. */
export type Expansions = {
  projects: ReadonlyMap<string, LiveProject>
  goals: ReadonlyMap<string, LiveGoal>
  issues: ReadonlyMap<string, LiveIssue>
  briefs: ReadonlyMap<string, LiveBrief>
  reports: ReadonlyMap<string, LiveReport>
  users: ReadonlyMap<string, LiveUser>
  todos: ReadonlyMap<string, LiveList<LiveTodo>>
}

const whole = <T>(found: ReadonlyMap<string, T>, id: unknown): T | string =>
  found.get(id as string) ?? (id as string)

/** Puts the records that `paths` name in place of their ids. */
export function expandRecord(
  record: LiveOrchestrator | LiveAgent,
  paths: ReadonlySet<string>,
  found: Expansions
): void {
  if (paths.has('project'))
    record.project = whole(found.projects, record.project)
  if (paths.has('user') && record.user !== null)
    record.user = whole(found.users, record.user)
  if (paths.has('todos')) record.todos = found.todos.get(record.id)
  if (record.object === 'live.orchestrator') {
    if (paths.has('goal') && record.goal !== null)
      record.goal = whole(found.goals, record.goal)
    if (paths.has('issues'))
      record.issues = record.issues.map((id) => whole(found.issues, id))
    return
  }
  if (paths.has('issue') && record.issue !== null)
    record.issue = whole(found.issues, record.issue)
  if (paths.has('brief') && record.brief !== null)
    record.brief = whole(found.briefs, record.brief)
  if (paths.has('report') && record.report !== null)
    record.report = whole(found.reports, record.report)
}
