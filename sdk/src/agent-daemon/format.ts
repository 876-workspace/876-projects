import type { AgentSession } from '../types/agent-sessions.js'

export const formatDuration = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/** What one status line needs; `null` fields print as `-`. */
export type ChildStatus = {
  taskId: string
  status: string
  route: string | null
  briefKey: string | null
  startedAt: number | null
  summary: string | null
  report: { id: string; status: string; synthetic: boolean } | null
  endReason: string | null
  pendingQuestion: boolean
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
  const rawStatus = session.processStatus ?? session.state
  const status =
    rawStatus === 'running' &&
    session.runtime?.metadata?.unobserved === true
      ? 'running (unobserved)'
      : rawStatus
  return {
    taskId: session.assignment?.task?.id ?? session.id,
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
    pendingQuestion: (session.accessRequests ?? []).some(
      (request) => request.status === 'pending'
    ),
  }
}

function nextStep(child: ChildStatus): string {
  if (child.pendingQuestion) return 'answer question'
  if (RUNNING.has(child.status)) return 'wait'
  if (child.status === 'startup_failed')
    return `fix environment: ${child.endReason ?? 'unknown'}`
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
  return [
    `${child.taskId}  ${child.status}  ${child.route ?? '-'}  Brief ${child.briefKey ?? '-'}  ${elapsed}  ${child.summary ?? '-'}`,
    `  report: ${report}   review: not reviewed   next: ${nextStep(child)}`,
  ]
}

/** The single line `eight76 wait` prints for a terminal event. */
export const formatWaitLine = (event: {
  executionId: string | null
  runtimeStatus: string
  endReason: string | null
  endDetail?: string
  reportId: string | null
}) =>
  `${event.executionId ?? '-'} ${event.runtimeStatus} reason=${event.endReason ?? 'none'} report=${event.reportId ?? 'none'}${event.endDetail ? `\n${event.endDetail}` : ''}`

export const formatWaitTimeout = (waitedMs: number, running: number) =>
  `timeout after ${formatDuration(waitedMs)}; children still running: ${running}`
