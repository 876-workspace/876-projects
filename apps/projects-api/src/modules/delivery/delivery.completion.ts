import type {
  CompletionBlocker,
  TrackingHealthResult,
  TrackingRequirementResult,
} from '@876/projects/contracts'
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
    reconciliationPolicy?: string
    developmentLinkPolicy?: string
    policyVersion?: number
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

// Tracking v2: hard invariants protect record validity and may reject
// completion. Everything else is a tracking gap and never blocks truthful
// Run termination. See docs/projects tracking v2 plan.
export function resolveHardCompletionBlockers(
  state: RunCompletionState
): CompletionBlocker[] {
  const active = state.executions.filter(
    (execution) =>
      execution.status === 'queued' || execution.status === 'running'
  )
  if (active.length)
    return [{ kind: 'executions', ids: active.map((e) => e.id) }]
  return []
}

export function resolveTrackingRequirements(
  state: RunCompletionState
): TrackingRequirementResult[] {
  const mode = state.policy?.trackingMode ?? 'standard'
  const requirements: TrackingRequirementResult[] = []
  const planMissing = !state.run.planPageId || !state.run.planRevisionId
  if (planMissing) {
    const required =
      mode === 'strict' || state.policy?.planPolicy === 'required'
    requirements.push({
      kind: 'plan',
      state: required ? 'missing' : 'not-required',
      reason: required ? 'Plan required for healthy tracking' : undefined,
      relatedIds: [state.run.id],
    })
  } else {
    requirements.push({ kind: 'plan', state: 'satisfied' })
  }
  const docsStatus = state.run.docsStatus ?? null
  if (!docsStatus) {
    const required = state.policy?.docsImpactPolicy === 'required'
    requirements.push({
      kind: 'documentation',
      state: required ? 'missing' : 'not-required',
      reason: required ? 'Documentation outcome not declared' : undefined,
      relatedIds: [state.run.id],
    })
  } else if (docsStatus === 'pending' || docsStatus === 'skipped') {
    requirements.push({
      kind: 'documentation',
      state: 'pending',
      reason: `Documentation ${docsStatus}`,
      relatedIds: [state.run.id],
    })
  } else {
    requirements.push({ kind: 'documentation', state: 'satisfied' })
  }
  const openSteps = (state.steps ?? []).filter(
    (step) => !['completed', 'canceled', 'skipped'].includes(step.status)
  )
  requirements.push({
    kind: 'steps',
    state: openSteps.length ? 'pending' : 'satisfied',
    reason: openSteps.length ? 'Steps not terminal' : undefined,
    relatedIds: openSteps.map((s) => s.id),
  })
  const openTasks = (state.taskAttempts ?? []).filter((task) =>
    ['pending', 'in-progress', 'blocked'].includes(task.status)
  )
  requirements.push({
    kind: 'tasks',
    state: openTasks.length ? 'pending' : 'satisfied',
    reason: openTasks.length ? 'Task attempts not terminal' : undefined,
    relatedIds: openTasks.map((t) => t.id),
  })
  const failedChecks = state.checks.filter((c) => c.status === 'failed')
  const pendingChecks = state.checks.filter((c) => c.status === 'pending')
  if (failedChecks.length) {
    requirements.push({
      kind: 'verification',
      state: 'failed',
      reason: 'Verification failed',
      relatedIds: failedChecks.map((c) => c.id),
    })
  } else if (pendingChecks.length) {
    requirements.push({
      kind: 'verification',
      state: 'pending',
      reason: 'Verification pending',
      relatedIds: pendingChecks.map((c) => c.id),
    })
  } else if (
    state.policy?.verificationPolicy === 'required' &&
    !state.checks.some((c) => c.status === 'passed')
  ) {
    requirements.push({
      kind: 'verification',
      state: 'missing',
      reason: 'Passing verification required for healthy tracking',
      relatedIds: [state.run.id],
    })
  } else {
    requirements.push({ kind: 'verification', state: 'satisfied' })
  }
  const openCriteria = state.criteria.filter(
    (c) => c.status !== 'passed' && c.status !== 'waived'
  )
  requirements.push({
    kind: 'criteria',
    state: openCriteria.length ? 'pending' : 'satisfied',
    reason: openCriteria.length ? 'Acceptance criteria open' : undefined,
    relatedIds: openCriteria.map((c) => c.id),
  })
  const finalReports = state.reports.filter((r) => r.status === 'final')
  const reported = new Set(finalReports.map((r) => r.executionId))
  const missingReports = state.executions.filter(
    (e) =>
      (e.status === 'completed' || e.status === 'failed') &&
      (mode === 'strict' ||
        !state.policy ||
        state.policy.reportPolicy === 'all-executions' ||
        (state.policy.reportPolicy === 'delegated-only' &&
          e.parentExecutionId !== null)) &&
      !reported.has(e.id)
  )
  if (missingReports.length && mode !== 'light') {
    requirements.push({
      kind: 'report',
      state: 'missing',
      reason: 'Final reports missing',
      relatedIds: missingReports.map((e) => e.id),
    })
  } else {
    requirements.push({ kind: 'report', state: 'satisfied' })
  }
  const orchestrated =
    state.run.strategy === 'delegated' ||
    (state.run.strategy === 'mixed' &&
      state.executions.some((e) => e.parentExecutionId !== null))
  if (orchestrated) {
    const orchestrators = state.executions.filter(
      (e) => e.role === 'orchestrator'
    )
    const ids = new Set(orchestrators.map((e) => e.id))
    const hasOrchestration = finalReports.some(
      (r) => r.kind === 'orchestration' && ids.has(r.executionId)
    )
    if (!orchestrators.length || !hasOrchestration) {
      requirements.push({
        kind: 'orchestrator',
        state: 'missing',
        reason: 'Orchestration report missing',
        relatedIds: orchestrators.length ? [...ids] : [state.run.id],
      })
    } else {
      requirements.push({ kind: 'orchestrator', state: 'satisfied' })
    }
  } else {
    requirements.push({ kind: 'orchestrator', state: 'not-required' })
  }
  return requirements
}

export function resolveTrackingHealth(
  state: RunCompletionState
): TrackingHealthResult {
  const requirements = resolveTrackingRequirements(state)
  let satisfied = 0
  let pending = 0
  let failed = 0
  let unavailable = 0
  for (const item of requirements) {
    if (item.state === 'satisfied' || item.state === 'not-required')
      satisfied += 1
    else if (item.state === 'failed') failed += 1
    else if (item.state === 'unavailable') unavailable += 1
    else pending += 1
  }
  const status =
    unavailable > 0
      ? 'degraded'
      : failed > 0 || pending > 0
        ? 'attention-required'
        : 'complete'
  return {
    status,
    requirements,
    summary: { satisfied, pending, failed, unavailable },
  }
}

// Legacy name retained for compatibility. Now returns hard blockers only;
// tracking gaps are exposed via resolveTrackingHealth and never block.
export function resolveCompletionBlockers(
  state: RunCompletionState
): CompletionBlocker[] {
  return resolveHardCompletionBlockers(state)
}
