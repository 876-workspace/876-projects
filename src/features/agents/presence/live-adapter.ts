/**
 * Level 1 of the live records to the closed Live card. It holds the
 * orchestrators and counts of the agents under them, never their rows.
 */
import type { LiveAgentCounts, LiveOrchestrator } from '@876/projects/contracts'
import {
  IDLE_ACTIVITY,
  isPlaceholderTitle,
  isUntitled,
  presenceAgent,
  runCardKey,
  STAGE_PHASE,
} from './adapter'
import { STATE_LABELS } from './execution-list'
import type { PresenceCardModel, PresenceExecution } from './types'

const isWorking = ({ state, health }: LiveOrchestrator) =>
  state === 'running' && health !== 'stalled'

/** Working itself, or with agents that run. */
export function isLiveOrchestrator(record: LiveOrchestrator): boolean {
  return isWorking(record) || record.agent_counts.running > 0
}

const heard = (record: LiveOrchestrator) =>
  record.last_active_at ?? record.started_at ?? 0

/** The working orchestrator heard from last leads. */
const byLead = (a: LiveOrchestrator, b: LiveOrchestrator) =>
  Number(isWorking(b)) - Number(isWorking(a)) || heard(b) - heard(a)

export type LiveRunGroup = {
  key: string
  /** The lead first. */
  orchestrators: LiveOrchestrator[]
}

/** One entry per card, by the rule of `groupSessionsByRun`. */
export function groupOrchestratorsByRun(
  records: readonly LiveOrchestrator[]
): LiveRunGroup[] {
  const groups = new Map<string, LiveOrchestrator[]>()
  for (const record of records) {
    const key = runCardKey({
      id: record.id,
      runId: record.run,
      userId: typeof record.user === 'string' ? record.user : record.user?.id,
      unplanned: !record.issue_keys.length,
    })
    groups.set(key, [...(groups.get(key) ?? []), record])
  }
  return [...groups].map(([key, orchestrators]) => ({
    key,
    orchestrators: orchestrators.sort(byLead),
  }))
}

/** The agents of all of them, and each one besides the lead, which is a row. */
function cardCounts(orchestrators: LiveOrchestrator[]): LiveAgentCounts {
  const counts = { queued: 0, running: 0, finished: 0, failed: 0, total: 0 }
  orchestrators.forEach(({ agent_counts, ...record }, index) => {
    counts.queued += agent_counts.queued
    counts.running += agent_counts.running
    counts.finished += agent_counts.finished
    counts.failed += agent_counts.failed
    counts.total += agent_counts.total
    if (index === 0) return
    // A stalled one needs attention, as an inactive row does.
    const state =
      record.state === 'running' && record.health === 'stalled'
        ? 'failed'
        : record.state
    counts[state] += 1
    counts.total += 1
  })
  return counts
}

function leadExecution(
  record: LiveOrchestrator,
  title: string,
  now: number
): PresenceExecution {
  const queued = record.state === 'queued'
  const startedAt = record.started_at ?? record.last_active_at ?? now
  const { activity } = record
  return {
    id: record.id,
    parentId: null,
    depth: 0,
    startedAt,
    finishedAt: record.ended_at,
    lastActivityAt: record.last_active_at ?? startedAt,
    state:
      record.state === 'finished' || record.state === 'failed'
        ? 'ended'
        : record.health === 'active'
          ? 'live'
          : 'inactive',
    live: isWorking(record),
    queued,
    ...presenceAgent(record.harness, record.model, record.effort),
    title,
    todos: [],
    taskCounts: {
      total: record.todo_counts.total,
      completed: record.todo_counts.done,
      inProgress: record.current_todo ? 1 : 0,
    },
    role: 'orchestrator',
    currentTask: record.current_todo?.title ?? null,
    activity:
      activity && !IDLE_ACTIVITY.test(activity.text.trim())
        ? { ...activity, title: null }
        : null,
    stage: record.stage,
  }
}

/** The closed card of one group of `groupOrchestratorsByRun`. */
export function toLivePresenceCard(
  orchestrators: LiveOrchestrator[],
  now: number,
  projectName?: string | null
): PresenceCardModel {
  const lead = orchestrators[0]!
  const issueKey =
    orchestrators.find((record) => record.issue_keys.length)?.issue_keys[0] ??
    null
  const sessionTitle =
    isUntitled(lead.title) || isPlaceholderTitle(lead.title)
      ? (issueKey ?? projectName?.trim() ?? 'Agent run')
      : lead.title
  const goalName =
    typeof lead.goal === 'object' ? lead.goal?.name.trim() : undefined
  const execution = leadExecution(lead, sessionTitle, now)
  const counts = cardCounts(orchestrators)
  return {
    id: lead.id,
    title: goalName || sessionTitle,
    issueKey,
    ...(issueKey ? {} : { unplanned: true }),
    projectName: projectName?.trim() || null,
    destination: issueKey ? `/issues/${encodeURIComponent(issueKey)}` : null,
    status: STATE_LABELS[execution.state],
    terminal: false,
    phase: STAGE_PHASE[lead.stage],
    stage: lead.stage,
    runId: lead.run,
    note: null,
    shape: counts.total ? 'orchestrated' : 'solo',
    description: execution.currentTask ?? 'Working',
    summary: null,
    lastActivityAt: execution.lastActivityAt,
    executions: [execution],
    agentCounts: counts,
    todos: [],
    taskCounts: { ...execution.taskCounts, blocked: 0, failed: 0 },
  }
}
