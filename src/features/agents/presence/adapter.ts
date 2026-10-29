import {
  agentSessionState,
  type AgentSession,
  type AgentSessionState,
} from '@876/projects/contracts'
import { isGenericAgentName, resolvePresenceIdentity } from './identity'
import { formatReasoningEffortLabel } from './reasoning-label'
import { STATE_LABELS } from './execution-list'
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
const seconds = (iso: string | null | undefined) =>
  iso ? Date.parse(iso) / 1000 : 0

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

/**
 * solo: no workers. chain: a worker has workers of its own, or workers ran
 * strictly one after another. Otherwise orchestrated (parallel workers).
 */
export function workflowShape(session: AgentSession): PresenceShape {
  const workers = flatten(session).slice(1)
  if (!workers.length) return 'solo'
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
      title: task.title,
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

/** Assignment title; placeholders and raw ids fall back to the task or role. */
function assignmentTitle(session: AgentSession): string {
  const title = session.title?.trim()
  const raw = [
    session.identity.model.value,
    session.identity.harness.value,
  ].map((value) => value?.trim().toLowerCase())
  const placeholder = raw.some(
    (value) => value && title?.toLowerCase() === `${value} session`
  )
  // Older servers fell back to "<harness> · <ISSUE-KEY>"; the card already
  // shows both, so that is a placeholder too.
  const legacy =
    title === 'Untitled work' ||
    Boolean(session.issueKey && title?.endsWith(` · ${session.issueKey}`))
  if (
    title &&
    !placeholder &&
    !legacy &&
    !isGenericAgentName(title) &&
    title.toLowerCase() !== session.identity.role?.toLowerCase() &&
    !raw.includes(title.toLowerCase())
  )
    return title
  const tasks = [...(session.tasks ?? [])].sort(
    (a, b) => a.position - b.position
  )
  return (
    session.currentTask?.trim() ||
    tasks.find((task) => task.status === 'pending')?.title.trim() ||
    tasks.findLast((task) => task.status === 'done')?.title.trim() ||
    'Untitled work'
  )
}

/** A root session is live work only while not ended. */
export function isLiveSession(session: AgentSession, now: number): boolean {
  const state = agentSessionState(session, now * 1000)
  return (
    session.parentId === null &&
    session.rootId === session.id &&
    session.state !== 'ended' &&
    !session.outcome &&
    (state === 'active' || state === 'idle')
  )
}

export function toPresenceExecution(
  session: AgentSession,
  now: number,
  depth: number = session.depth
): PresenceExecution {
  // Age the stored activity timestamp client-side; the server recomputes the
  // same value on each read, so the card never goes stale between polls.
  const aged = agentSessionState(session, now * 1000)
  const state: PresenceState =
    session.outcome || session.state === 'ended'
      ? 'ended'
      : session.progressStatus === 'telemetry_lost'
        ? 'lost'
        : session.progressStatus === 'no_progress' && aged === 'active'
          ? 'quiet'
          : STATE_MAP[aged]
  const identity = resolvePresenceIdentity({
    harness: session.identity.harness.value,
    model: session.identity.model.value,
  })
  const effort = session.identity.reasoningEffort.value?.trim()
  const todos = toTodos(session)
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
    live: aged === 'active' && state !== 'ended',
    harnessName: identity.harnessName,
    harnessIconKey: identity.harnessIconKey,
    modelName: identity.modelName,
    modelIconKey: identity.modelIconKey,
    title: assignmentTitle(session),
    role: session.identity.role,
    outcome: session.outcome,
    assignment: session.assignment,
    runtime: session.runtime,
    reasoning: effort ? formatReasoningEffortLabel(effort) : null,
    currentTask:
      session.currentTask ??
      todos.find((todo) => todo.status === 'in-progress')?.title ??
      null,
    todos,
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

const STAGE_PHASE: Record<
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

/** Maps an agent-session tree to the props the restored Live card expects. */
export function toPresenceCard(
  session: AgentSession,
  now: number,
  projectName?: string | null
): PresenceCardModel {
  const all = flatten(session)
  const levels = depths(session)
  const executions = all.map((entry) =>
    toPresenceExecution(entry, now, levels.get(entry.id) ?? entry.depth)
  )
  const own = executions[0]!
  const terminal = own.state === 'ended'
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
  return {
    id: session.id,
    title: own.title,
    issueKey: session.issueKey,
    projectName: projectName?.trim() || null,
    destination: session.issueKey
      ? `/issues/${encodeURIComponent(session.issueKey)}`
      : null,
    status,
    terminal,
    phase,
    stage: terminal ? null : session.stage,
    runSteps: session.runSteps,
    stageHistory: session.stageHistory,
    milestones: session.milestones,
    attempts: session.attempts,
    runId: session.runId,
    note: session.note?.trim() || null,
    shape: workflowShape(session),
    description: session.currentTask ?? session.note ?? 'Working',
    summary: session.summary,
    lastActivityAt: own.lastActivityAt,
    executions,
    todos,
    taskCounts: {
      total: session.taskCounts.total,
      completed: session.taskCounts.done,
      inProgress: inProgress.length,
      blocked: 0,
      failed: 0,
    },
  }
}
