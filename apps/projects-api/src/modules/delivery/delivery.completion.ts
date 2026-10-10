import type { CompletionBlocker } from '@876/projects/contracts'
import type {
  AcceptanceCriterionRow,
  AgentExecutionRow,
  ImplementationRunRow,
  VerificationCheckRow,
} from './delivery.serializers.js'
import type { ExecutionReportRow } from './delivery.report-repository.js'

export type RunCompletionState = {
  run: Pick<ImplementationRunRow, 'id' | 'strategy'> & {
    planPageId?: string | null
    planRevisionId?: string | null
    docsStatus?: string | null
  }
  steps?: readonly { id: string; status: string }[]
  taskAttempts?: readonly { id: string; status: string }[]
  policy?: {
    trackingMode: string
    planPolicy: string
    reportPolicy: string
    verificationPolicy?: string
    docsImpactPolicy?: string
  } | null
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
  const mode = state.policy?.trackingMode ?? 'standard'
  if (state.policy?.docsImpactPolicy === 'required' && !state.run.docsStatus)
    blockers.push({ kind: 'documentation', ids: [state.run.id] })
  {
    const openSteps = (state.steps ?? []).filter(
      (step) => !['completed', 'canceled', 'skipped'].includes(step.status)
    )
    if (openSteps.length)
      blockers.push({ kind: 'steps', ids: openSteps.map((step) => step.id) })
    const openTasks = (state.taskAttempts ?? []).filter((task) =>
      ['pending', 'in-progress', 'blocked'].includes(task.status)
    )
    if (openTasks.length)
      blockers.push({ kind: 'tasks', ids: openTasks.map((task) => task.id) })
  }
  if (
    (mode === 'strict' || state.policy?.planPolicy === 'required') &&
    (!state.run.planPageId || !state.run.planRevisionId)
  )
    blockers.push({ kind: 'plan', ids: [state.run.id] })
  const openChecks = state.checks.filter(
    (check) => check.status === 'pending' || check.status === 'failed'
  )
  if (openChecks.length)
    blockers.push({ kind: 'checks', ids: openChecks.map((check) => check.id) })
  else if (
    state.policy?.verificationPolicy === 'required' &&
    !state.checks.some((check) => check.status === 'passed')
  )
    blockers.push({ kind: 'checks', ids: [state.run.id] })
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
      (mode === 'strict' ||
        !state.policy ||
        state.policy.reportPolicy === 'all-executions' ||
        (state.policy.reportPolicy === 'delegated-only' &&
          execution.parentExecutionId !== null)) &&
      !reported.has(execution.id)
  )
  if (missing.length && mode !== 'light')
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
