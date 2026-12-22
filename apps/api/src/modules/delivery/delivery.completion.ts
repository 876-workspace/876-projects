import type {
  CompletionBlocker,
  DocsGate,
  RunResult,
  TrackingHealthResult,
  TrackingRequirementResult,
} from '@876/projects/contracts'
import { docsGateForPolicy, stricterDocsGate } from '@876/projects/contracts'
import type {
  AcceptanceCriterionRow,
  ExecutionRow,
  RunRow,
  VerificationRow,
} from './delivery.serializers.js'
import type { ExecutionReportRow } from './delivery.report-repository.js'

import {
  resolveEffectiveRunTrackingPolicy,
  type TrackingPolicyLike,
  type TrackingPolicySnapshotLike,
} from './delivery.policy-snapshot.js'
import { canTransitionRun, isTerminalRunStatus } from './delivery.lifecycle.js'
import {
  DOCS_GATES,
  DOCS_MESSAGES,
  isSemanticTaskClass,
  runStatusSchema,
} from '@876/projects/contracts'
import { isExternalProvenance } from '@876/projects/runtime/trust'

export type { TrackingPolicyLike, TrackingPolicySnapshotLike }
export {
  buildRunPolicySnapshot,
  parseTrackingPolicySnapshot,
  resolveEffectiveRunTrackingPolicy,
} from './delivery.policy-snapshot.js'

export type RunCompletionState = {
  run: Pick<RunRow, 'id' | 'strategy'> & {
    status?: string
    planId?: string | null
    planRevisionId?: string | null
    docsStatus?: string | null
    documentationEvidence?: unknown
    docsDebt?: {
      blocked: number
      oldestBlockedAt: number | null
      contract?: number
      behaviour?: number
      tier1Unresolved?: string[]
      behaviourUnresolved?: string[]
      gate?: DocsGate | null
      // Open and total requirements for the Run's changed paths, from
      // docsDebtForRun. Informational requirements are not counted.
      required?: {
        total: number
        missing: number
        incomplete: number
        incompleteUnitKeys: string[]
        depth: string
      }
    } | null
    docsGate?: DocsGate | null
    preferences?:
      | readonly { key: string; value: unknown }[]
      | Record<string, unknown>
      | null
    snapshot?: unknown
    preferenceSnapshot?: unknown
    briefSnapshot?: unknown
    reconciledAt?: bigint | number | null
    workingBranch?: string | null
    headRevision?: string | null
    trackingPolicySnapshot?: string | Record<string, unknown> | null
  }
  docsGate?: DocsGate | null
  // False when the Documentation module is off for the organization.
  docsEnabled?: boolean
  preferences?:
    readonly { key: string; value: unknown }[] | Record<string, unknown> | null
  steps?: readonly { id: string; status: string; sourceRef?: string | null }[]
  briefs?: readonly {
    id: string
    status: string
    stepId?: string | null
    phaseId?: string | null
  }[]
  taskAttempts?: readonly {
    id: string
    status: string
    aliases?: string[]
    taskClass?: string | null
  }[]
  policy?: TrackingPolicyLike | null
  checks: readonly (Pick<VerificationRow, 'id' | 'status'> & {
    evidenceProvenance?: string | null
  })[]
  criteria: readonly Pick<AcceptanceCriterionRow, 'id' | 'status'>[]
  executions: readonly Pick<
    ExecutionRow,
    'id' | 'status' | 'role' | 'parentExecutionId'
  >[]
  reports: readonly Pick<
    ExecutionReportRow,
    'executionId' | 'kind' | 'status'
  >[]
  // Reconciliation evidence. The repository layer derives `performed` from
  // the explicit marker (or stored legacy repository changes), so
  // legacy reconciliations made before explicit markers still count.
  reconciliation?: { performed: boolean }
  // Durable software concepts linked to this Run (touched scope only; never
  // a scan of the project catalog).
  touchedEntities?: readonly {
    entityId: string
    docsStatus?: string | null
    docsReason?: string | null
  }[]
  // Stale bindings scoped to touched entities only.
  staleBindings?: { possiblyStale: number; needsReview: number }
  // Development links known on the owning issue.
  developmentLinks?: readonly {
    kind: string
    runId?: string | null
  }[]
}

/**
 * Provider (GitHub) evidence is displayed beside 876 verification and is never
 * proof for any gate, pass or fail. Everything that feeds completion state
 * must go through this.
 */
export function gateChecks<T extends { evidenceProvenance?: string | null }>(
  checks: readonly T[]
): T[] {
  return checks.filter(
    (check) => !isExternalProvenance(check.evidenceProvenance)
  )
}

// Maps an unmet expectation to a requirement state. `required` surfaces as
// missing (pending under light, which never reports missing); `recommended`
// surfaces as pending (suppressed under light, where it is informational at
// most); `off` is always not-required.
function absence(
  level: 'required' | 'recommended' | 'off',
  mode: string
): 'missing' | 'pending' | 'not-required' {
  if (level === 'off') return 'not-required'
  if (level === 'required') return mode === 'light' ? 'pending' : 'missing'
  return mode === 'light' ? 'not-required' : 'pending'
}

function parseDocsGate(value: unknown): DocsGate | null {
  return typeof value === 'string' &&
    (DOCS_GATES as readonly string[]).includes(value)
    ? (value as DocsGate)
    : null
}

function extractDocsGate(raw: unknown): DocsGate | null {
  if (!raw) return null
  const directString = parseDocsGate(raw)
  if (directString) return directString
  if (typeof raw === 'string') {
    try {
      return extractDocsGate(JSON.parse(raw))
    } catch {
      return null
    }
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        item &&
        typeof item === 'object' &&
        (item as { key?: unknown }).key === 'docs.gate'
      ) {
        const parsed = parseDocsGate((item as { value?: unknown }).value)
        if (parsed) return parsed
      }
    }
    return null
  }
  if (typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const direct =
    parseDocsGate(record['docs.gate']) ?? parseDocsGate(record.docsGate)
  if (direct) return direct
  if ('preferences' in record) {
    const nested = extractDocsGate(record.preferences)
    if (nested) return nested
  }
  for (const nestedKey of [
    'snapshot',
    'preferenceSnapshot',
    'trackingPolicySnapshot',
    'briefSnapshot',
  ]) {
    if (nestedKey in record) {
      const nested = extractDocsGate(record[nestedKey])
      if (nested) return nested
    }
  }
  return null
}

/**
 * The Run's documentation gate (D08). `docsDebt.gate` is the documentation
 * policy's gate for the project, already combined with any stricter value
 * the Run's snapshots pin; a gate pinned on the Run itself can only tighten
 * it. With no resolved policy the built-in default applies (`required` with
 * scope `contracts`), never `off` by default.
 */
export function resolveEffectiveDocsGate(state: RunCompletionState): DocsGate {
  if (state.docsEnabled === false) return 'off'
  const pinned = stricterDocsGate(
    stricterDocsGate(
      extractDocsGate(state.run.trackingPolicySnapshot),
      extractDocsGate(state.run)
    ),
    extractDocsGate(state.docsGate)
  )
  const resolved =
    extractDocsGate(state.run.docsDebt?.gate) ??
    docsGateForPolicy({ enforcement: 'required', scope: 'contracts' })
  return stricterDocsGate(pinned, resolved) ?? resolved
}

// Tracking v2: hard invariants protect record validity and may reject
// completion. Everything else is a tracking gap and never blocks truthful
// Run termination. See docs/projects tracking v2 plan.
export function resolveHardCompletionBlockers(
  state: RunCompletionState,
  finalizingExecutionId?: string
): CompletionBlocker[] {
  const finalizer = finalizingExecutionId
    ? state.executions.find(
        (execution) =>
          execution.id === finalizingExecutionId &&
          execution.status === 'running' &&
          execution.parentExecutionId === null
      )
    : undefined
  const active = state.executions.filter(
    (execution) =>
      (execution.status === 'queued' || execution.status === 'running') &&
      execution.id !== finalizer?.id
  )
  const blockers: CompletionBlocker[] = []
  if (active.length || (finalizingExecutionId && !finalizer))
    blockers.push({
      kind: 'executions',
      ids: [
        ...new Set([
          ...active.map((execution) => execution.id),
          ...(finalizingExecutionId && !finalizer
            ? [finalizingExecutionId]
            : []),
        ]),
      ],
    })
  if (
    state.run.status &&
    (!runStatusSchema.safeParse(state.run.status).success ||
      !canTransitionRun(runStatusSchema.parse(state.run.status), 'completed'))
  )
    blockers.push({ kind: 'run-transition', ids: [state.run.id] })
  const gate = resolveEffectiveDocsGate(state)
  const tier1Unresolved = state.run.docsDebt?.tier1Unresolved ?? []
  const behaviourUnresolved = state.run.docsDebt?.behaviourUnresolved ?? []
  if ((gate === 'contracts' || gate === 'all') && tier1Unresolved.length > 0)
    blockers.push({ kind: 'docs-gate-contracts', ids: tier1Unresolved })
  if (gate === 'all' && behaviourUnresolved.length > 0)
    blockers.push({ kind: 'docs-gate-all', ids: behaviourUnresolved })
  return blockers
}

export function isOpenCompletionBriefStatus(status: string): boolean {
  return status === 'ready' || status === 'dispatched' || status === 'running'
}

/**
 * Whether a Brief is on a held Step: its own Step, or the Step mirrored from its
 * Plan phase (a Brief moved between Runs keeps the phase but not the Step).
 */
export function isHeldBrief(
  brief: { stepId?: string | null; phaseId?: string | null },
  steps: readonly { id: string; status: string; sourceRef?: string | null }[]
): boolean {
  return steps.some(
    (step) =>
      step.status === 'held' &&
      (step.id === brief.stepId ||
        (Boolean(brief.phaseId) && step.sourceRef === brief.phaseId))
  )
}

export function resolveResultCompletionBlockers(
  state: RunCompletionState,
  result: RunResult,
  finalizingExecutionId?: string
): CompletionBlocker[] {
  const blockers = resolveHardCompletionBlockers(
    state,
    finalizingExecutionId
  ).filter((blocker) => result === 'completed' || blocker.kind === 'executions')
  if (result !== 'completed') return blockers
  const unresolved = [
    [
      'briefs',
      (state.briefs ?? []).filter(
        (brief) =>
          isOpenCompletionBriefStatus(brief.status) &&
          !isHeldBrief(brief, state.steps ?? [])
      ),
    ],
    [
      'tasks',
      (state.taskAttempts ?? []).filter(
        (task) =>
          isSemanticTaskClass(task.taskClass) &&
          !['completed', 'canceled'].includes(task.status)
      ),
    ],
    [
      'checks',
      resolveEffectiveRunTrackingPolicy(state.run, state.policy ?? null)
        .verificationPolicy === 'required'
        ? gateChecks(state.checks).filter(
            (check) => !['passed', 'waived'].includes(check.status)
          )
        : [],
    ],
    [
      'criteria',
      state.criteria.filter(
        (criterion) => !['passed', 'waived'].includes(criterion.status)
      ),
    ],
    [
      'steps',
      (state.steps ?? []).filter((step) =>
        ['failed', 'blocked'].includes(step.status)
      ),
    ],
  ] as const
  for (const [kind, items] of unresolved)
    if (items.length) blockers.push({ kind, ids: items.map((item) => item.id) })
  const effective = resolveEffectiveRunTrackingPolicy(
    state.run,
    state.policy ?? null
  )
  if (
    effective.verificationPolicy === 'required' &&
    !gateChecks(state.checks).length
  )
    blockers.push({ kind: 'checks', ids: [state.run.id] })
  return blockers
}

export function resolveFinalizationReadiness(state: RunCompletionState) {
  if (isTerminalRunStatus(state.run.status ?? '')) return 'terminal' as const
  const root = state.executions.find(
    (execution) =>
      execution.parentExecutionId === null && execution.status === 'running'
  )
  const blockers = resolveResultCompletionBlockers(state, 'completed', root?.id)
  if (!blockers.length) return 'ready' as const
  if (
    state.run.status === 'blocked' ||
    state.steps?.some((step) => step.status === 'blocked')
  )
    return 'blocked' as const
  return 'not-ready' as const
}

export function verificationOutcome(state: RunCompletionState) {
  const required =
    resolveEffectiveRunTrackingPolicy(state.run, state.policy ?? null)
      .verificationPolicy === 'required'
  if (!gateChecks(state.checks).length)
    return required ? ('required-missing' as const) : ('not-run' as const)
  if (gateChecks(state.checks).some((check) => check.status === 'failed'))
    return required
      ? ('required-failed' as const)
      : ('advisory-failed' as const)
  if (
    gateChecks(state.checks).some(
      (check) => !['passed', 'waived'].includes(check.status)
    )
  )
    return required ? ('required-missing' as const) : ('not-run' as const)
  return gateChecks(state.checks).some((check) => check.status === 'waived')
    ? ('waived' as const)
    : ('passed' as const)
}

// The one Docs line of the tracking checklist. Never contributes a completion
// blocker; blocking is the docs.gate's job (resolveHardCompletionBlockers).
function resolveDocsRequirement(
  state: RunCompletionState,
  docsImpactPolicy: string | undefined
): TrackingRequirementResult {
  const required = state.run.docsDebt?.required
  if (state.docsEnabled === false || docsImpactPolicy === 'off' || !required)
    return { kind: 'documentation', state: 'not-required' }
  const relatedIds = [state.run.id]
  if (required.missing > 0)
    return {
      kind: 'documentation',
      state: 'missing',
      reason: DOCS_MESSAGES.requirementMissing
        .replace('{n}', String(required.missing + required.incomplete))
        .replace('{depth}', required.depth),
      relatedIds,
    }
  if (required.incomplete > 0)
    return {
      kind: 'documentation',
      state: 'pending',
      reason: DOCS_MESSAGES.requirementPending
        .replace('{n}', String(required.incomplete))
        .replace('{unitKeys}', required.incompleteUnitKeys.join(', ')),
      relatedIds,
    }
  return {
    kind: 'documentation',
    state: required.total > 0 ? 'satisfied' : 'not-required',
    reason:
      required.total > 0
        ? DOCS_MESSAGES.requirementSatisfied
        : DOCS_MESSAGES.requirementNotRequired,
  }
}

export function resolveTrackingRequirements(
  state: RunCompletionState
): TrackingRequirementResult[] {
  const effective = resolveEffectiveRunTrackingPolicy(
    state.run,
    state.policy ?? null
  )
  const mode = effective.trackingMode
  const requirements: TrackingRequirementResult[] = []
  const planMissing = !state.run.planId || !state.run.planRevisionId
  if (planMissing) {
    const level =
      mode === 'strict' || effective.planPolicy === 'required'
        ? 'required'
        : effective.planPolicy === 'off'
          ? 'off'
          : 'recommended'
    const result = absence(level, mode)
    requirements.push({
      kind: 'plan',
      state: result,
      reason:
        result === 'not-required'
          ? undefined
          : 'Plan required for healthy tracking',
      relatedIds: [state.run.id],
    })
  } else {
    requirements.push({ kind: 'plan', state: 'satisfied' })
  }
  requirements.push(resolveDocsRequirement(state, effective.docsImpactPolicy))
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
    ['pending', 'in-progress', 'blocked', 'failed'].includes(task.status)
  )
  requirements.push({
    kind: 'tasks',
    state: openTasks.length ? 'pending' : 'satisfied',
    reason: openTasks.length ? 'Task attempts unresolved' : undefined,
    relatedIds: openTasks.map((t) => t.id),
  })
  const failedChecks = gateChecks(state.checks).filter(
    (c) => c.status === 'failed'
  )
  const pendingChecks = gateChecks(state.checks).filter(
    (c) => c.status === 'pending' || c.status === 'running'
  )
  const passedChecks = gateChecks(state.checks).filter(
    (c) => c.status === 'passed'
  )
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
  } else if (passedChecks.length) {
    requirements.push({ kind: 'verification', state: 'satisfied' })
  } else {
    const level =
      effective.verificationPolicy === 'required'
        ? 'required'
        : effective.verificationPolicy === 'off'
          ? 'off'
          : 'recommended'
    const result = absence(level, mode)
    requirements.push({
      kind: 'verification',
      state: result,
      reason:
        result === 'not-required'
          ? undefined
          : 'Passing verification required for healthy tracking',
      relatedIds: [state.run.id],
    })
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
  if (effective.reportPolicy === 'none') {
    requirements.push({ kind: 'report', state: 'not-required' })
  } else {
    const finalReports = state.reports.filter((r) => r.status === 'final')
    const reported = new Set(finalReports.map((r) => r.executionId))
    const missingReports = state.executions.filter(
      (e) =>
        (e.status === 'completed' || e.status === 'failed') &&
        (mode === 'strict' ||
          effective.reportPolicy === 'all-executions' ||
          (effective.reportPolicy === 'delegated-only' &&
            e.parentExecutionId !== null)) &&
        !reported.has(e.id)
    )
    if (!missingReports.length) {
      requirements.push({ kind: 'report', state: 'satisfied' })
    } else if (mode === 'light') {
      // Light mode suppresses report findings to informational at most.
      requirements.push({ kind: 'report', state: 'not-required' })
    } else {
      requirements.push({
        kind: 'report',
        state: 'missing',
        reason: 'Final reports missing',
        relatedIds: missingReports.map((e) => e.id),
      })
    }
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
    const hasOrchestration = state.reports.some(
      (r) =>
        r.kind === 'orchestration' &&
        r.status === 'final' &&
        ids.has(r.executionId)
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
  const reconciliationLevel =
    effective.reconciliationPolicy === 'required'
      ? 'required'
      : effective.reconciliationPolicy === 'off'
        ? 'off'
        : 'recommended'
  const reconciled =
    state.reconciliation?.performed ?? state.run.reconciledAt != null
  if (reconciliationLevel === 'off') {
    requirements.push({ kind: 'reconciliation', state: 'not-required' })
  } else if (reconciled) {
    requirements.push({ kind: 'reconciliation', state: 'satisfied' })
  } else {
    const result = absence(reconciliationLevel, mode)
    requirements.push({
      kind: 'reconciliation',
      state: result,
      reason:
        result === 'not-required'
          ? undefined
          : 'Repository reconciliation not performed',
      relatedIds: [state.run.id],
    })
  }
  const touched = state.touchedEntities ?? []
  if (reconciliationLevel === 'off') {
    requirements.push({
      kind: 'software-reconciliation',
      state: 'not-required',
    })
  } else if (
    touched.length &&
    touched.some(
      (entity) => entity.docsStatus == null || entity.docsStatus === 'open'
    )
  ) {
    // Reconciliation linked durable concepts but their documentation
    // follow-up remains: still a tracking gap, never a blocker.
    requirements.push({
      kind: 'software-reconciliation',
      state: 'pending',
      reason: 'Touched software concepts have open Docs obligations',
      relatedIds: touched.map((t) => t.entityId),
    })
  } else if (touched.length) {
    requirements.push({ kind: 'software-reconciliation', state: 'satisfied' })
  } else if (reconciled) {
    // Reconciliation explicitly assessed the run and linked no durable
    // concepts: nothing further is expected.
    requirements.push({
      kind: 'software-reconciliation',
      state: 'not-required',
    })
  } else {
    // No linked durable concept applies to this Run. A missing repository
    // assessment is reported independently by the reconciliation requirement.
    requirements.push({
      kind: 'software-reconciliation',
      state: 'not-required',
    })
  }
  const stale = state.staleBindings ?? { possiblyStale: 0, needsReview: 0 }
  if (reconciliationLevel === 'off' || !touched.length) {
    requirements.push({ kind: 'stale-reference', state: 'not-required' })
  } else if (stale.needsReview > 0) {
    requirements.push({
      kind: 'stale-reference',
      state: 'pending',
      reason: `${stale.needsReview} touched reference(s) need review`,
      relatedIds: touched.map((t) => t.entityId),
    })
  } else if (stale.possiblyStale > 0) {
    requirements.push({
      kind: 'stale-reference',
      state: 'pending',
      reason: `${stale.possiblyStale} touched reference(s) possibly stale`,
      relatedIds: touched.map((t) => t.entityId),
    })
  } else {
    requirements.push({ kind: 'stale-reference', state: 'satisfied' })
  }
  if (effective.developmentLinkPolicy === 'off') {
    requirements.push({ kind: 'development-link', state: 'not-required' })
  } else {
    // when-known / required-for-health: only known artifacts are expected.
    // A missing PR is never required; manufacturing one would falsify
    // tracking. Branch and commit links are expected when the run already
    // knows the branch or an observed commit.
    const links = (state.developmentLinks ?? []).filter(
      (link) => link.runId == null || link.runId === state.run.id
    )
    const kinds = new Set(links.map((l) => l.kind))
    const missing: string[] = []
    if (state.run.workingBranch && !kinds.has('branch')) missing.push('branch')
    if (state.run.headRevision && !kinds.has('commit')) missing.push('commit')
    if (!missing.length) {
      requirements.push({ kind: 'development-link', state: 'satisfied' })
    } else {
      const result = absence('required', mode)
      requirements.push({
        kind: 'development-link',
        state: result,
        reason:
          result === 'not-required'
            ? undefined
            : `Known development artifact(s) not linked: ${missing.join(', ')}`,
        relatedIds: [state.run.id],
      })
    }
  }
  if (state.executions.length) {
    requirements.push({ kind: 'execution-record', state: 'satisfied' })
  } else {
    const result = isTerminalRunStatus(state.run.status ?? '')
      ? 'missing'
      : absence('recommended', mode)
    requirements.push({
      kind: 'execution-record',
      state: result,
      reason:
        result === 'not-required'
          ? undefined
          : 'No execution history recorded for this run',
      relatedIds: [state.run.id],
    })
  }
  return requirements
}

// Enforcement stays advisory: completing without any docs assessment succeeds
// but says so in the completion result.
export function docsAssessmentWarning(
  state: RunCompletionState
): string | null {
  if (state.run.docsStatus) return null
  const docs = resolveTrackingRequirements(state).find(
    (item) => item.kind === 'documentation'
  )
  return docs && (docs.state === 'missing' || docs.state === 'pending')
    ? 'No docs assessment was recorded for this Run. Run the docs.check workflow and update affected pages with the docs.write workflow, or record a no-impact reason.'
    : null
}

export function resolveTrackingHealth(
  state: RunCompletionState
): TrackingHealthResult {
  const requirements = resolveTrackingRequirements(state)
  let satisfied = 0
  let notRequired = 0
  let pending = 0
  let missing = 0
  let failed = 0
  let unavailable = 0
  for (const item of requirements) {
    if (item.state === 'satisfied') satisfied += 1
    else if (item.state === 'not-required') notRequired += 1
    else if (item.state === 'missing') missing += 1
    else if (item.state === 'failed') failed += 1
    else if (item.state === 'unavailable') unavailable += 1
    else pending += 1
  }
  const status =
    unavailable > 0
      ? 'degraded'
      : failed > 0 || pending > 0 || missing > 0
        ? 'attention-required'
        : 'complete'
  return {
    status,
    requirements,
    summary: { satisfied, notRequired, pending, missing, failed, unavailable },
  }
}
