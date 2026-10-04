import type {
  AgentExecution,
  AgentExecutionReportSummary,
  ImplementationBrief,
  VerificationCheck,
} from '@876/projects/contracts'
import type { DeliveryBriefLane } from '@/types/delivery-workspace'

export function preferredReport(
  reports: readonly AgentExecutionReportSummary[]
) {
  const current = reports.filter((report) => report.status !== 'superseded')
  return (
    [...(current.length ? current : reports)].sort(
      (a, b) =>
        Number(b.status === 'final') - Number(a.status === 'final') ||
        b.sequence - a.sequence
    )[0] ?? null
  )
}
export function buildBriefLanes(
  briefs: readonly ImplementationBrief[],
  executions: readonly AgentExecution[],
  reports: readonly AgentExecutionReportSummary[],
  checks: readonly VerificationCheck[]
): DeliveryBriefLane[] {
  const executionsById = new Map(
    executions.map((execution) => [execution.id, execution])
  )
  const executionsByBrief = new Map<string, AgentExecution[]>()
  const reportsByExecution = new Map<string, AgentExecutionReportSummary[]>()
  const checksByExecution = new Map<string, VerificationCheck[]>()
  const checksByBrief = new Map<string, VerificationCheck[]>()
  for (const execution of executions)
    if (execution.briefId) {
      const group = executionsByBrief.get(execution.briefId) ?? []
      group.push(execution)
      executionsByBrief.set(execution.briefId, group)
    }
  for (const report of reports) {
    const group = reportsByExecution.get(report.executionId) ?? []
    group.push(report)
    reportsByExecution.set(report.executionId, group)
  }
  for (const check of checks) {
    if (check.executionId) {
      const group = checksByExecution.get(check.executionId) ?? []
      group.push(check)
      checksByExecution.set(check.executionId, group)
    } else if (check.briefId) {
      const group = checksByBrief.get(check.briefId) ?? []
      group.push(check)
      checksByBrief.set(check.briefId, group)
    }
  }
  return [...briefs]
    .sort((a, b) => a.position - b.position)
    .map((brief) => ({
      brief,
      authorExecution: brief.authoredByExecutionId
        ? (executionsById.get(brief.authoredByExecutionId) ?? null)
        : null,
      checks: checksByBrief.get(brief.id) ?? [],
      executions: [...(executionsByBrief.get(brief.id) ?? [])]
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
        .map((execution) => {
          const history = [
            ...(reportsByExecution.get(execution.id) ?? []),
          ].sort((a, b) => b.sequence - a.sequence)
          return {
            execution,
            reports: history,
            latestReport: preferredReport(history),
            checks: checksByExecution.get(execution.id) ?? [],
          }
        }),
    }))
}
