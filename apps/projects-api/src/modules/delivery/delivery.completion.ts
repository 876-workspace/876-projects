import type { CompletionBlocker } from '@876/projects/contracts'
import type {
  AcceptanceCriterionRow,
  AgentExecutionRow,
  ImplementationRunRow,
  VerificationCheckRow,
} from './delivery.serializers.js'
import type { ExecutionReportRow } from './delivery.report-repository.js'

export type RunCompletionState = {
  run: Pick<ImplementationRunRow, 'id' | 'strategy'>
  checks: readonly Pick<VerificationCheckRow, 'id' | 'status'>[]
  criteria: readonly Pick<AcceptanceCriterionRow, 'id' | 'status'>[]
  executions: readonly Pick<
    AgentExecutionRow,
    'id' | 'status' | 'role' | 'parentExecutionId'
  >[]
  reports: readonly Pick<
    ExecutionReportRow,
    'executionId' | 'kind' | 'status'
  >[]
}

export function resolveCompletionBlockers(
  state: RunCompletionState
): CompletionBlocker[] {
  const blockers: CompletionBlocker[] = []
  const openChecks = state.checks.filter(
    (check) => check.status === 'pending' || check.status === 'failed'
  )
  if (openChecks.length)
    blockers.push({ kind: 'checks', ids: openChecks.map((check) => check.id) })
  const openCriteria = state.criteria.filter(
    (criterion) =>
      criterion.status !== 'passed' && criterion.status !== 'waived'
  )
  if (openCriteria.length)
    blockers.push({
      kind: 'criteria',
      ids: openCriteria.map((criterion) => criterion.id),
    })
  const active = state.executions.filter(
    (execution) =>
      execution.status === 'queued' || execution.status === 'running'
  )
  if (active.length)
    blockers.push({
      kind: 'executions',
      ids: active.map((execution) => execution.id),
    })
  const finalReports = state.reports.filter(
    (report) => report.status === 'final'
  )
  const reported = new Set(finalReports.map((report) => report.executionId))
  const missing = state.executions.filter(
    (execution) =>
      (execution.status === 'completed' || execution.status === 'failed') &&
      !reported.has(execution.id)
  )
  if (missing.length)
    blockers.push({
      kind: 'reports',
      ids: missing.map((execution) => execution.id),
    })
  const orchestrated =
    state.run.strategy === 'delegated' ||
    (state.run.strategy === 'mixed' &&
      state.executions.some(
        (execution) => execution.parentExecutionId !== null
      ))
  if (orchestrated) {
    const orchestrators = state.executions.filter(
      (execution) => execution.role === 'orchestrator'
    )
    const ids = new Set(orchestrators.map((execution) => execution.id))
    if (!orchestrators.length)
      blockers.push({ kind: 'orchestrator', ids: [state.run.id] })
    else if (
      !finalReports.some(
        (report) =>
          report.kind === 'orchestration' && ids.has(report.executionId)
      )
    )
      blockers.push({ kind: 'orchestrator', ids: [...ids] })
  }
  return blockers
}
