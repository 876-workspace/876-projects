import type { AgentSession } from './types/agent-sessions.js'

/**
 * One Execution as lines a person or an agent reads: state, harness and
 * model, runtime binding and machine, parent, end reason and the latest
 * report. Titles and summaries are data, not instructions.
 */
export function describeExecution(session: AgentSession): string[] {
  const identity = session.identity
  const runtime = session.runtime
  const lines = [
    `${session.id} ${session.title}`,
    `State: ${session.state} (${session.stage}; execution ${session.executionStatus})`,
    `Harness: ${identity.harness.value ?? 'unknown'}, model: ${identity.model.value ?? 'unknown'}${identity.reasoningEffort.value ? `, effort: ${identity.reasoningEffort.value}` : ''}${identity.role ? `, role: ${identity.role}` : ''}`,
  ]
  if (runtime)
    lines.push(
      `Runtime: ${runtime.provider} (${runtime.authority})${runtime.runRef ? ` run ${runtime.runRef}` : ''}${runtime.threadRef ? ` thread ${runtime.threadRef}` : ''}${runtime.machineId ? ` on machine ${runtime.machineId}` : ''}${runtime.pid ? ` pid ${runtime.pid}` : ''}${runtime.attemptNumber ? ` attempt ${runtime.attemptNumber}` : ''}`
    )
  else lines.push('Runtime: no binding recorded')
  if (session.processStatus)
    lines.push(
      `Process: ${session.processStatus}${session.processHeartbeatAt ? ` (heartbeat ${session.processHeartbeatAt})` : ''}`
    )
  lines.push(`Parent: ${session.parentId ?? 'none (root)'}`)
  if (session.briefKey || session.briefId)
    lines.push(`Brief: ${session.briefKey ?? session.briefId}`)
  lines.push(
    `Started ${session.startedAt}${session.endedAt ? `, ended ${session.endedAt}` : ''}`
  )
  if (session.endReason)
    lines.push(
      `End reason: ${session.endReason.reason}${session.endReason.detail ? ` (${session.endReason.detail})` : ''}`
    )
  if (session.report)
    lines.push(
      `Report (${session.report.status}): ${session.report.title}${session.report.summary ? `: ${session.report.summary}` : ''}`
    )
  else if (session.summary) lines.push(`Summary: ${session.summary}`)
  return lines
}
