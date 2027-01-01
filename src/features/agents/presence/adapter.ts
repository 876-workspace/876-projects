import {
  agentSessionState,
  isActiveAgentSession,
  cleanWorkName,
  resolveWorkName,
  summarizeWork,
  type AgentSession,
  type AgentSessionState,
} from '@876/projects/contracts'
import { resolvePresenceIdentity, stripReasoningEffortSuffix } from './identity'
import { formatReasoningEffortLabel } from './reasoning-label'
import { STATE_LABELS } from './execution-list'
import { linkRelaunches } from './attempt-groups'
import { didRealWork } from './row-status'
import type {
  PresenceCardModel,
  PresenceExecution,
  PresenceReport,
  PresenceShape,
  PresenceState,
  PresenceTodo,
  PresenceTone,
} from './types'

const STATE_MAP: Record<AgentSessionState, PresenceState> = {
  active: 'live',
  idle: 'inactive',
  stalled: 'inactive',
  ended: 'ended',
}
const GENERIC_ACTIVITY =
  /^(agent|agent session|.* session|orchestrator|general[- ]purpose|explore|worker|subagent|default|unknown|untitled work)$/i
/**
 * Signals that only say a turn ended ("Waiting for the next prompt"). They
 * are activity for liveness, but say nothing about the work, so never shown.
 */
export const IDLE_ACTIVITY = /^waiting for the next prompt\.?$/i
const seconds = (iso: string | null | undefined) =>
  iso ? Date.parse(iso) / 1000 : 0

export const isUntitled = (title: string | null | undefined) =>
  /^(untitled work|untitled)$/i.test((title ?? '').trim())

/**
 * Sessions with no Issue share the project's standing placeholder Issue. Its
 * title names the bucket, not the work, so it never titles a session.
 */
const UNPLANNED_PLACEHOLDER = /^agent sessions without an issue$/i
export const isPlaceholderTitle = (title: string) =>
  UNPLANNED_PLACEHOLDER.test(title.trim())
const ownSessionTitle = (session: AgentSession) =>
  session.title && isPlaceholderTitle(session.title) ? null : session.title

function flatten(session: AgentSession): AgentSession[] {
  return [
    session,
    ...(session.children ?? []).flatMap((child) => flatten(child)),
  ]
}

/** Tree depth per session id; independent of the server `depth` field. */
function depths(
  session: AgentSession,
  depth = 0,
  out = new Map<string, number>()
) {
  out.set(session.id, depth)
  for (const child of session.children ?? []) depths(child, depth + 1, out)
  return out
}

/** Another top-level session of the Run, shown on the lead's card. */
const isPeer = (session: AgentSession) =>
  session.parentId !== null && session.rootId === session.id

/**
 * solo: no other agents. chain: a worker has workers of its own, or workers ran
 * strictly one after another. Otherwise orchestrated (parallel workers). The
 * Run's other orchestrators are not steps, so their workers make no chain.
 */
export function workflowShape(session: AgentSession): PresenceShape {
  const agents = flatten(session).slice(1)
  if (!agents.length) return 'solo'
  const workers = agents.filter((agent) => !isPeer(agent))
  if (workers.some((worker) => (worker.children?.length ?? 0) > 0))
    return 'chain'
  if (workers.length < 2) return 'orchestrated'
  const ordered = [...workers].sort(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)
  )
  const sequential = ordered.every((worker, index) => {
    const previous = ordered[index - 1]
    if (!previous) return true
    return (
      previous.endedAt != null &&
      Date.parse(worker.startedAt) >= Date.parse(previous.endedAt)
    )
  })
  return sequential ? 'chain' : 'orchestrated'
}

function toReport(session: AgentSession): PresenceReport | null | undefined {
  if (session.report === undefined || session.report === null)
    return session.report
  return { title: session.report.title, status: session.report.status }
}

function toTodos(session: AgentSession): PresenceTodo[] {
  return [...(session.tasks ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((task) => ({
      id: task.id,
      title: cleanWorkName(task.title) || task.title,
      workerIds: task.workerExecutions?.map((worker) => worker.id),
      workerStates: Object.fromEntries(
        (task.workerExecutions ?? []).map((worker) => [
          worker.id,
          worker.status,
        ])
      ),
      workerStatus: task.workerStatus,
      status:
        task.status === 'in_progress'
          ? 'in-progress'
          : task.status === 'done'
            ? 'completed'
            : task.status,
    }))
}

/**
 * Descriptive name. The server resolves it; this re-runs the same shared
 * resolver so titles from older servers (issue-key prefixes, "<harness> ·
 * <KEY>", placeholders) still read as a name. Run and parent titles are only
 * known server-side, so sibling and Run-title de-duplication stays there.
 */
function stableTitle(session: AgentSession): string {
  const tasks = [...(session.tasks ?? [])].sort(
    (a, b) => a.position - b.position
  )
  return resolveWorkName({
    isRoot:
      session.parentId === null || session.identity.role === 'orchestrator',
    sessionTitle: ownSessionTitle(session),
    briefTitle: session.assignment?.brief?.title,
    taskTitle: session.assignment?.task?.title,
    currentTask: session.currentTask,
    pendingTask: tasks.find((task) => task.status === 'pending')?.title,
    doneTask: tasks.findLast((task) => task.status === 'done')?.title,
    role: session.identity.role,
    reserved: [session.identity.model.value, session.identity.harness.value],
  })
}

/** A root remains visible while it or one of its descendants is live. */
export function isLiveSession(session: AgentSession, now: number): boolean {
  return (
    session.parentId === null &&
    session.rootId === session.id &&
    hasLiveAgent(session, now)
  )
}

export function hasLiveAgent(session: AgentSession, now: number): boolean {
  return (
    isActiveAgentSession(session, now * 1000) ||
    (session.children ?? []).some((child) => hasLiveAgent(child, now))
  )
}

/** The live orchestrator heard from last leads; the rest follow in that order. */
function byLead(now: number) {
  const rank = (session: AgentSession) =>
    ((session.identity.role ?? 'orchestrator') === 'orchestrator' ? 2 : 0) +
    (isActiveAgentSession(session, now * 1000) ? 1 : 0)
  const heard = (session: AgentSession) =>
    session.lastActivityAt ?? session.startedAt
  return (a: AgentSession, b: AgentSession) =>
    rank(b) - rank(a) || heard(b).localeCompare(heard(a))
}

/** One Run's top-level sessions as the lead's tree, the others as rows in it. */
export function runTree(sessions: AgentSession[], now: number): AgentSession {
  if (sessions.length === 1) return sessions[0]!
  const [lead, ...others] = [...sessions].sort(byLead(now))
  return {
    ...lead!,
    accessRequests: sessions.flatMap((entry) => entry.accessRequests ?? []),
    children: [
      ...(lead!.children ?? []),
      // Each keeps its own `rootId`, which is what tells it from a worker.
      ...others.map((other) => ({
        ...other,
        parentId: lead!.id,
        identity: {
          ...other.identity,
          role: other.identity.role ?? 'orchestrator',
        },
      })),
    ],
  }
}

/**
 * What a card is keyed by: the Run and the person. A session with no Run, or
 * only the standing no-Issue one, keeps its own card. A session with no
 * recorded user is the viewer's.
 */
export function runCardKey(
  session: {
    id: string
    runId?: string
    userId?: string | null
    unplanned?: boolean
  },
  viewerId = ''
): string {
  return session.runId && !session.unplanned
    ? `${session.runId} ${session.userId ?? viewerId}`
    : session.id
}

/** One entry per live card: the top-level sessions one person has on a Run. */
export function groupSessionsByRun(
  sessions: readonly AgentSession[],
  now: number,
  viewerId = ''
): AgentSession[] {
  const runs = new Map<string, AgentSession[]>()
  for (const session of sessions) {
    const key = runCardKey(session, viewerId)
    runs.set(key, [...(runs.get(key) ?? []), session])
  }
  return [...runs.values()].map((run) => runTree(run, now))
}

/** Brief, then Task title when the resolver found nothing better; else unnamed. */
function namedTitle(session: AgentSession, resolved: string): string {
  if (!isUntitled(resolved)) return resolved
  return (
    cleanWorkName(session.assignment?.brief?.title) ||
    cleanWorkName(session.assignment?.task?.title) ||
    resolved
  )
}

/** The harness, model and effort an agent shows, from what it reported. */
export function presenceAgent(
  harness: string | null,
  model: string | null,
  reasoningEffort: string | null,
  catalogModel?: { key: string; name: string } | null
) {
  const rawEffort = reasoningEffort?.trim() || null
  const rawModel = model?.trim() || null
  const { model: cleanModel, inferredEffort } = rawModel
    ? stripReasoningEffortSuffix(rawModel, rawEffort)
    : { model: null, inferredEffort: null }
  const effort = rawEffort ?? inferredEffort
  const identity = resolvePresenceIdentity({
    harness,
    model: cleanModel,
    reasoningEffort: effort,
  })
  const catalog = identity.modelName ? catalogModel : undefined
  return {
    harnessName: identity.harnessName,
    harnessIconKey: identity.harnessIconKey,
    harnessKey: harness?.trim() || null,
    modelKey: catalog?.key ?? (identity.modelName ? cleanModel || null : null),
    // The catalog was asked and has no such model.
    ...(catalog === null ? { inCatalog: false } : {}),
    rawModelIdentifier: rawModel,
    modelName: catalog?.name ?? identity.modelName,
    modelIconKey: identity.modelIconKey,
    reasoning: effort ? formatReasoningEffortLabel(effort) : null,
  }
}

export function toPresenceExecution(
  session: AgentSession,
  now: number,
  depth: number = session.depth,
  attempts: AgentSession['attempts'] = []
): PresenceExecution {
  const mine = attempts?.find((item) => item.executionId === session.id)
  const supersededBy =
    mine && attempts
      ? (attempts
          .filter(
            (item) => item.issueId === mine.issueId && item.number > mine.number
          )
          .sort((a, b) => a.number - b.number)[0]?.executionId ?? null)
      : null
  // Age the stored activity timestamp client-side; the server recomputes the
  // same value on each read, so the card never goes stale between polls.
  const aged = agentSessionState(
    {
      ...session,
      process: session.processStatus
        ? {
            status: session.processStatus,
            heartbeatAt: session.processHeartbeatAt ?? null,
          }
        : null,
    },
    now * 1000
  )
  const state: PresenceState =
    session.outcome || session.state === 'ended'
      ? 'ended'
      : session.progressStatus === 'telemetry_lost'
        ? 'lost'
        : session.progressStatus === 'no_progress' && aged === 'active'
          ? 'quiet'
          : STATE_MAP[aged]
  const todos = toTodos(session)
  const queued = session.processStatus === 'pending' && state !== 'ended'
  // 876 cannot see a cloud agent, so its session is never shown as live, not
  // even in the ended and all lists (its handoff says when it last reported).
  const live =
    session.runtime?.provider !== 'handoff' &&
    isActiveAgentSession(session, now * 1000)
  // While live, the title follows the in-progress task (like Claude Code's
  // subagent list); ended rows read as the stable name. Generic labels never win.
  const activity = cleanWorkName(session.activity?.title || session.currentTask)
  const activityOk = activity && !GENERIC_ACTIVITY.test(activity)
  const isWorker =
    session.parentId !== null && session.identity.role !== 'orchestrator'
  return {
    id: session.id,
    parentId: session.parentId,
    depth,
    report: toReport(session),
    startedAt: seconds(session.startedAt),
    finishedAt: session.endedAt ? seconds(session.endedAt) : null,
    lastActivityAt: seconds(session.lastActivityAt ?? session.startedAt),
    state,
    // "No progress reported" still has fresh server activity, so it is live.
    live,
    queued,
    ...(session.launchFailed ? { launchFailed: true } : {}),
    ...presenceAgent(
      session.identity.harness.value,
      session.identity.model.value,
      session.identity.reasoningEffort.value,
      session.identity.catalogModel
    ),
    title:
      isWorker && live && activityOk
        ? activity
        : namedTitle(session, stableTitle(session)),
    stableTitle: namedTitle(session, stableTitle(session)),
    // Orchestrator notes are free text; they are kept on the session but not shown.
    summary: summarizeWork(session.report?.summary, session.summary),
    role: session.identity.role,
    typeName: session.identity.typeName,
    outcome: session.outcome,
    endReason: session.endReason ?? null,
    changedPathCount: session.changedPaths?.length ?? 0,
    supersededBy,
    issueId: mine?.issueId ?? null,
    assignment: session.assignment,
    runtime: session.runtime,
    runtimeSummary: session.runtimeSummary,
    currentTask:
      session.currentTask ??
      todos.find((todo) => todo.status === 'in-progress')?.title ??
      null,
    todos,
    stage: state === 'ended' ? null : session.stage,
    activity:
      session.activity &&
      state !== 'ended' &&
      !IDLE_ACTIVITY.test(session.activity.text.trim())
        ? {
            text: session.activity.text,
            kind: session.activity.kind,
            at: seconds(session.activity.at),
            title: session.activity.title ?? null,
          }
        : null,
    taskCounts: {
      total: session.taskCounts.total,
      completed: session.taskCounts.done,
      inProgress: todos.filter((todo) => todo.status === 'in-progress').length,
    },
  }
}

const OUTCOME_LABEL = {
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
  handed_off: 'Handed off',
} as const

export const STAGE_PHASE: Record<
  AgentSession['stage'],
  { label: string; tone: PresenceTone }
> = {
  planning: { label: 'Planning', tone: 'neutral' },
  implementing: { label: 'Implementing', tone: 'neutral' },
  verifying: { label: 'Verifying', tone: 'good' },
  reviewing: { label: 'Reviewing', tone: 'neutral' },
  blocked: { label: 'Blocked', tone: 'bad' },
  waiting: { label: 'Waiting on you', tone: 'neutral' },
}

/**
 * The open Issue of the live session heard from last, else the card's own
 * Issue while that one is still open.
 */
function currentIssueKey(
  sessions: readonly AgentSession[],
  now: number
): string | null {
  const open = sessions.filter((entry) => entry.issueKey && !entry.issueDone)
  const newest = open
    .filter((entry) => isActiveAgentSession(entry, now * 1000))
    .sort((a, b) =>
      (b.lastActivityAt ?? b.startedAt).localeCompare(
        a.lastActivityAt ?? a.startedAt
      )
    )[0]
  return (
    (newest ?? open.find((entry) => entry === sessions[0]))?.issueKey ?? null
  )
}

/** Maps an agent-session tree to the props the restored Live card expects. */
export function toPresenceCard(
  session: AgentSession,
  now: number,
  projectName?: string | null
): PresenceCardModel {
  const all = flatten(session)
  const levels = depths(session)
  const mapped = all.map((entry) =>
    toPresenceExecution(
      entry,
      now,
      levels.get(entry.id) ?? entry.depth,
      session.runAttempts
    )
  )
  const own = mapped[0]!
  // A worker that did real work but has no name of its own reads as the Issue
  // or task it served (the card's title) rather than "Untitled work".
  const fallback = own.title
  // One card per task: a relaunch replaces the attempt it retried. Grouped on
  // each worker's own name, before unnamed workers borrow the card's title.
  const executions = linkRelaunches(mapped).map((execution, index) =>
    index > 0 &&
    !isUntitled(fallback) &&
    isUntitled(execution.title) &&
    didRealWork(execution, now)
      ? { ...execution, title: fallback, stableTitle: fallback }
      : execution
  )
  const terminal =
    own.state === 'ended' && !executions.some((entry) => entry.live)
  const status = terminal
    ? session.outcome
      ? OUTCOME_LABEL[session.outcome]
      : STATE_LABELS.ended
    : STATE_LABELS[own.state]
  const phase = terminal
    ? {
        label: status,
        tone: (session.outcome === 'completed'
          ? 'good'
          : session.outcome === 'failed'
            ? 'bad'
            : 'neutral') as PresenceTone,
      }
    : STAGE_PHASE[session.stage]
  const todos = toTodos(session)
  const inProgress = todos.filter((todo) => todo.status === 'in-progress')
  // A live card names the work in progress, never a finished Issue.
  const issueKey = terminal ? session.issueKey : currentIssueKey(all, now)
  const sessionTitle = isUntitled(own.title)
    ? (issueKey ?? projectName?.trim() ?? 'Agent run')
    : own.title
  // An orchestrator's card reads as the Goal it serves (D3).
  const goalName =
    session.identity.role === 'orchestrator' || executions.length > 1
      ? session.goalName?.trim()
      : null
  const cardTitle = goalName || sessionTitle
  const endedExecutionIds = new Set(
    executions
      .filter((execution) => execution.state === 'ended')
      .map((execution) => execution.id)
  )
  return {
    id: session.id,
    title: cardTitle,
    sessionTitle: goalName && goalName !== sessionTitle ? sessionTitle : null,
    goalId: goalName ? session.goalId : null,
    ...(session.launchedBy
      ? {
          launchedBy: session.launchedBy.title ?? session.launchedBy.sessionId,
        }
      : {}),
    issueKey,
    ...(session.unplanned ? { unplanned: true } : {}),
    projectName: projectName?.trim() || null,
    destination: issueKey ? `/issues/${encodeURIComponent(issueKey)}` : null,
    status,
    terminal,
    phase,
    stage: terminal ? null : session.stage,
    stageHistory: session.stageHistory,
    milestones: session.milestones,
    attempts: session.runAttempts,
    runId: session.runId,
    note: null,
    shape: workflowShape(session),
    peerIds: (session.children ?? []).filter(isPeer).map((child) => child.id),
    description: session.currentTask ?? 'Working',
    summary: session.summary,
    lastActivityAt: own.lastActivityAt,
    executions,
    todos,
    pendingAccessRequests: (session.accessRequests ?? []).filter(
      (request) =>
        request.status === 'pending' &&
        !endedExecutionIds.has(request.executionId)
    ),
    taskCounts: {
      total: session.taskCounts.total,
      completed: session.taskCounts.done,
      inProgress: inProgress.length,
      blocked: 0,
      failed: 0,
    },
  }
}
