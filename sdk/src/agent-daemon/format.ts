import type { WorkerStartupNotice } from './startup-notice.js'
import { answerAccessRequestCommand } from '../delegations.js'
import { describeFailureCause } from './failure-cause.js'
import type { AgentSession } from '../types/agent-sessions.js'

export const formatDuration = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export const formatStartupNotice = (id: string, notice: WorkerStartupNotice) =>
  `Startup delayed for ${id} (${notice.phase}, ${formatDuration(notice.elapsedMs)}${notice.queuePosition ? `, queue #${notice.queuePosition}` : ''}): ${notice.detail.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ')}`

/** What one status line needs; `null` fields print as `-`. */
export type PendingQuestion = {
  requestId: string
  capability: string
  issueId: string
  reason: string
}

export type ChildStatus = {
  /** The worker's Execution ID: always shown, never replaced by the task. */
  executionId: string
  /** The task the worker is linked to, when it has one. */
  taskId: string | null
  /** This child runs workers of its own, so it is not listed as a plain worker. */
  orchestrator?: true
  status: string
  route: string | null
  briefKey: string | null
  startedAt: number | null
  summary: string | null
  report: { id: string; status: string; synthetic: boolean } | null
  endReason: string | null
  /** The end reason's detail text; the source of the one-line cause. */
  endDetail?: string | null
  startupNotice?: WorkerStartupNotice
  pendingQuestion: boolean
  pendingQuestions?: PendingQuestion[]
}

const SYNTHETIC_TITLE = /^Recovery report \(synthetic\)/
const RUNNING = new Set([
  'pending',
  'starting',
  'connected',
  'running',
  'running (unobserved)',
])

export function childStatusOf(session: AgentSession): ChildStatus {
  const harness = session.identity.harness.value
  const model = session.identity.model.value
  const pending = (session.accessRequests ?? []).filter(
    (request) => request.status === 'pending'
  )
  const rawStatus =
    session.outcome === 'cancelled'
      ? 'cancelled'
      : (session.processStatus ?? session.state)
  const status =
    rawStatus === 'running' && session.runtime?.metadata?.unobserved === true
      ? 'running (unobserved)'
      : rawStatus
  return {
    executionId: session.id,
    taskId: session.assignment?.task?.id ?? null,
    ...(session.identity.role === 'orchestrator'
      ? { orchestrator: true as const }
      : {}),
    status,
    route: harness && model ? `${harness}/${model}` : harness,
    briefKey: session.assignment?.brief?.id ?? null,
    startedAt: Date.parse(session.startedAt),
    summary: session.summary ?? session.currentTask,
    report: session.report
      ? {
          id: session.report.id,
          status: session.report.status,
          synthetic: SYNTHETIC_TITLE.test(session.report.title),
        }
      : null,
    endReason: session.endReason?.reason ?? null,
    endDetail: session.endReason?.detail ?? null,
    pendingQuestion: pending.length > 0,
    ...(pending.length > 0
      ? {
          pendingQuestions: pending.map((request) => ({
            requestId: request.id,
            capability: request.capability,
            issueId: request.issueId,
            reason: request.reason,
          })),
        }
      : {}),
  }
}

function nextStep(child: ChildStatus): string {
  if (child.status === 'cancelled' && !child.report) return 'none'
  if (child.pendingQuestion) return 'answer question'
  if (RUNNING.has(child.status)) return 'wait'
  if (child.status === 'startup_failed') {
    const cause = child.endDetail
      ? describeFailureCause(child.endDetail)
      : null
    const text = cause && cause.text !== 'unknown' ? cause.text : null
    if (cause && (cause.kind === 'billing' || cause.kind === 'auth'))
      return `fix account: ${cause.text}`
    return `fix environment: ${text ?? child.endReason ?? 'unknown'}`
  }
  if (child.report?.synthetic) return 'review recovery report and diff'
  return child.report ? 'review report' : 'wait'
}

/** One line per child, then the indented report and next-step detail. */
export function formatChildLines(child: ChildStatus, now: number): string[] {
  const elapsed =
    child.startedAt === null ? '-' : formatDuration(now - child.startedAt)
  const report = child.report
    ? `${child.report.id} (${child.report.status}${child.report.synthetic ? ', synthetic' : ''})`
    : 'none'
  const task = child.taskId ? `  task ${child.taskId}` : ''
  return [
    `${child.executionId}${child.orchestrator ? '  orchestrator' : ''}  ${child.status}  ${child.route ?? '-'}  Brief ${child.briefKey ?? '-'}  ${elapsed}  ${child.summary ?? '-'}${task}`,
    `  report: ${report}   review: not reviewed   next: ${nextStep(child)}`,
    ...(child.startupNotice ? [`  ${formatStartupNotice(child.executionId, child.startupNotice)}`] : []),
    ...(child.pendingQuestions ?? []).flatMap((question) => [
      `  question ${question.requestId}: ${question.capability} on ${question.issueId}: ${question.reason}`,
      `  answer: ${answerAccessRequestCommand(question.requestId)}`,
    ]),
  ]
}

/** The single line `eight76 wait` prints for a terminal or stall event. */
export const formatWaitLine = (event: {
  executionId: string | null
  runtimeStatus: string
  endReason: string | null
  waitReason?: string | null
  endDetail?: string
  reportId: string | null
}) =>
  `${event.executionId ?? '-'} ${event.runtimeStatus} reason=${event.waitReason ?? event.endReason ?? 'none'} report=${event.reportId ?? 'none'}${event.endDetail ? `\n${event.endDetail}` : ''}`

export const formatWaitTimeout = (waitedMs: number, running: number) =>
  `timeout after ${formatDuration(waitedMs)}; children still running: ${running}`

/** One line: workers running against the machine's limit, and the memory left for the next one. */
export const formatHeadroom = (headroom: {
  workers: number
  maxWorkers: number | null
  availableMb: number
  memorySampledAt?: number
}) =>
  `workers ${headroom.workers}${headroom.maxWorkers === null ? ' (no limit set)' : ` of ${headroom.maxWorkers}`}, ${headroom.availableMb} MB available (local daemon sample${headroom.memorySampledAt == null ? ', time unknown' : ` at ${new Date(headroom.memorySampledAt * 1000).toISOString()}`})`

/**
 * The route a started worker runs on, for launch summaries: harness, model
 * and effort as the daemon launched them, e.g. `claude, claude-sonnet-5-6, high`.
 */
export function formatLaunchRoute(route: {
  harness?: string | null
  model?: string | null
  effort?: string | null
}): string {
  return [route.harness, route.model, route.effort]
    .filter((part): part is string => Boolean(part))
    .join(', ')
}
