import {
  agentSessionState,
  type AgentSession,
  type AgentSessionState,
} from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { formatReasoningEffortLabel } from './reasoning-label'
import { STATE_LABELS } from './execution-list'
import type {
  PresenceCardModel,
  PresenceExecution,
  PresenceState,
  PresenceTodo,
  PresenceTone,
} from './types'

const STATE_MAP: Record<AgentSessionState, PresenceState> = {
  active: 'live',
  idle: 'quiet',
  stalled: 'lost',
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

export function toPresenceExecution(
  session: AgentSession,
  now: number
): PresenceExecution {
  const state = STATE_MAP[agentSessionState(session, now * 1000)]
  const { harness, model } = resolveAiIdentity({
    harness: session.identity.harness.value,
    model: session.identity.model.value,
    role: session.identity.role,
  })
  const effort = session.identity.reasoningEffort.value?.trim()
  return {
    id: session.id,
    parentId: session.parentId,
    startedAt: seconds(session.startedAt),
    finishedAt: session.endedAt ? seconds(session.endedAt) : null,
    lastActivityAt: seconds(session.lastActivityAt ?? session.startedAt),
    state,
    live: state === 'live',
    harnessName: session.identity.harness.value
      ? harness.name
      : 'Unknown harness',
    harnessIconKey: harness.iconKey,
    modelName: session.identity.model.value ? model.name : null,
    role: session.identity.role,
    reasoning: effort ? formatReasoningEffortLabel(effort) : null,
    currentTask: session.currentTask,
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
  waiting: { label: 'Waiting', tone: 'neutral' },
}

/** Maps an agent-session tree to the props the restored Live card expects. */
export function toPresenceCard(
  session: AgentSession,
  now: number,
  projectName?: string | null
): PresenceCardModel {
  const all = flatten(session)
  const executions = all.map((entry) => toPresenceExecution(entry, now))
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
  const todos: PresenceTodo[] = [...(session.tasks ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((task) => ({
      id: task.id,
      title: task.title,
      status:
        task.status === 'in_progress'
          ? 'in-progress'
          : task.status === 'done'
            ? 'completed'
            : task.status,
    }))
  const inProgress = todos.filter((todo) => todo.status === 'in-progress')
  return {
    id: session.id,
    title: session.title,
    issueKey: session.issueKey,
    projectName: projectName?.trim() || null,
    destination: session.issueKey
      ? `/issues/${encodeURIComponent(session.issueKey)}`
      : null,
    status,
    terminal,
    phase,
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
