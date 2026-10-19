import type { CompactRunContext, Execution, HarnessSession } from '../contracts'
import { LIVE_EXECUTION_TTL_SECONDS } from '../delivery-enums'
import type { ObserverHealth } from '../runtime/display-state'
import type {
  RuntimeGuidanceBoundary,
  RuntimeGuidanceItem,
  RuntimeGuidanceSnapshot,
} from '../types/runtime-guidance'

export function observedExecutionLease(
  execution: Execution,
  session: HarnessSession | null,
  now: number
) {
  const metadata = session?.metadata
  const observed = metadata?.leaseObservedAt
  const matches =
    session?.status === 'active' &&
    execution.status === 'running' &&
    execution.harnessSessionId === session.id &&
    metadata?.leaseExecutionId === execution.id &&
    typeof observed === 'number' &&
    observed <= now
  const leaseObservedAt = matches ? observed : null
  const expiresAt =
    leaseObservedAt === null
      ? null
      : leaseObservedAt + LIVE_EXECUTION_TTL_SECONDS
  return {
    state:
      expiresAt !== null && expiresAt >= now
        ? ('live' as const)
        : leaseObservedAt !== null
          ? ('recent' as const)
          : ('offline' as const),
    leaseObservedAt,
    expiresAt,
  }
}

export type RuntimeGuidanceRuntimeInput = {
  /** The v2 runtime observer owns liveness for this execution. */
  observerOwned: boolean
  observerHealth: ObserverHealth | null
}

const DEGRADED_OBSERVER_HEALTH: ReadonlySet<ObserverHealth> = new Set([
  'blind',
  'degraded',
  'lost',
])

export function projectRuntimeGuidance(
  execution: Execution,
  context: CompactRunContext,
  session: HarnessSession | null,
  boundary: RuntimeGuidanceBoundary,
  now: number,
  runtime?: RuntimeGuidanceRuntimeInput
): RuntimeGuidanceSnapshot {
  const presence = observedExecutionLease(execution, session, now)
  const obligations: RuntimeGuidanceItem[] = []
  const add = (
    code: RuntimeGuidanceItem['code'],
    message: string,
    actionTool?: string,
    severity: RuntimeGuidanceItem['severity'] = 'required'
  ) =>
    obligations.push({
      code,
      severity,
      message,
      ...(actionTool ? { actionTool } : {}),
    })
  const active = execution.status === 'running'
  if (active && context.lifecycle.readiness === 'ready')
    add(
      'FINALIZATION_READY',
      'Authorized work and required checks are complete. Finalize the current Run before ending the assignment.',
      'runs_complete'
    )
  const audit = boundary === 'handoff' || boundary === 'stop'
  // Observer-owned executions never ask the model to maintain leases:
  // the runtime plane owns liveness, and only a degraded observer at a
  // disclosure boundary produces an advisory. Every other active execution
  // without a live lease gets an automatic repair obligation by default:
  // establish presence, verify the lease, repair the adapter when
  // verification fails, then continue work.
  if (runtime?.observerOwned) {
    if (
      active &&
      runtime.observerHealth != null &&
      DEGRADED_OBSERVER_HEALTH.has(runtime.observerHealth) &&
      ['startup', 'resume', 'compact', 'handoff', 'stop'].includes(boundary)
    )
      add(
        'TELEMETRY_DEGRADED',
        `Runtime telemetry is ${runtime.observerHealth}. Disclose the degradation and verify observer recovery before continuing work.`,
        'observer_status_get',
        'important'
      )
  } else {
    if (active && presence.state !== 'live')
      add(
        'PRESENCE_MISSING',
        'This exact Execution has no live lease. Establish live presence, verify the lease, and repair the adapter when verification fails, before continuing work.',
        'delivery_live_scopes_list'
      )
    if (
      active &&
      presence.state !== 'live' &&
      ['startup', 'resume', 'compact'].includes(boundary)
    )
      add(
        'PRESENCE_VERIFY_DUE',
        'Verify a new lease observation and subsequent renewal for this native runtime.',
        'delivery_live_scopes_list'
      )
  }
  if (context.taskCounts.total === 0)
    add(
      'TASKS_MISSING',
      'Sync actionable Run Tasks and verify readback.',
      'run_tasks_sync'
    )
  const stageMismatch =
    boundary === 'verification' && context.run.status !== 'verifying'
  const stale =
    stageMismatch ||
    (active &&
      context.taskCounts.inProgress === 0 &&
      context.taskCounts.pending > 0)
  if (stale || audit)
    add(
      'TASKS_RECONCILE_DUE',
      'Reconcile current Tasks and read back the authoritative snapshot.',
      'run_tasks_list'
    )
  if (stageMismatch)
    add(
      'RUN_PHASE_RECONCILE',
      'Validation is underway; set Run and Step to verification.',
      'runs_update'
    )
  if (
    context.verification.pendingChecks.length ||
    context.verification.failedChecks.length
  )
    add(
      'VERIFICATION_PENDING',
      'Record pending or failed verification independently of task completion.',
      'verification_update'
    )
  const links = context.developmentLinks
  const branchLinked = links.some((l) => l.kind === 'branch')
  const commitLinked = links.some((l) => l.kind === 'commit')
  const pr = links.find((l) => l.kind === 'pull-request')
  if (context.run.workingBranch && !branchLinked)
    add(
      'DEVELOPMENT_LINK_MISSING',
      'The known branch is not linked in Projects.',
      'issue_development_link'
    )
  if (audit && !execution.reportResult)
    add(
      'REPORT_PENDING',
      'Submit this Execution’s truthful Report.',
      'execution_report_submit'
    )
  if (
    audit &&
    context.executions.some(
      (e) =>
        e.parentExecutionId === execution.id &&
        ['running', 'queued'].includes(e.status)
    )
  )
    add(
      'CHILD_EXECUTIONS_ACTIVE',
      'Inspect child Reports and reconcile their outcomes before root finalization.',
      'execution_context'
    )
  if (
    audit &&
    context.trackingHealth.requirements.some(
      (r) => !['satisfied', 'not-required'].includes(r.state)
    )
  )
    add(
      'COMPLETION_NOT_READY',
      'Tracking obligations remain; do not complete the Run from PR existence alone.',
      'development_context'
    )
  // Progressive Docs reminders. The documentation requirement already
  // encodes server-verified health, so guidance only surfaces it: failing
  // health at any boundary, unresolved debt at handoff audits, and one
  // startup nudge per implementing run. The three codes are mutually
  // exclusive and the snapshot cache deduplicates repeat reads.
  const docsRequirement = context.trackingHealth.requirements.find(
    (r) => r.kind === 'documentation'
  )
  const docsBlocking =
    docsRequirement !== undefined &&
    !['satisfied', 'not-required'].includes(docsRequirement.state)
  if (docsRequirement?.state === 'missing')
    add(
      'DOCS_HEALTH_FAILING',
      `Docs health is failing: ${docsRequirement.reason ?? 'obligations lack valid resolution'}. Resolve obligations with docs_context, then docs_apply, then development_reconcile.`,
      'docs_context'
    )
  else if (audit && docsRequirement?.state === 'pending')
    add(
      'DOCS_UNRESOLVED',
      `Docs are unresolved at handoff: ${docsRequirement.reason ?? 'open debt'}. Reconcile before handoff; block or waive with structured evidence.`,
      'development_reconcile',
      'important'
    )
  else if (
    boundary === 'startup' &&
    active &&
    context.run.status === 'implementing' &&
    !docsBlocking
  )
    add(
      'DOCS_CONTEXT_DUE',
      'Durable changes need Docs. Resolve current obligations with docs_context before the first durable edit.',
      'docs_context',
      'info'
    )
  return {
    generatedAt: now,
    lifecycle: {
      readiness: context.lifecycle.readiness ?? 'not-ready',
      ...(context.lifecycle.readiness === 'ready'
        ? { nextAction: 'runs_complete' as const }
        : {}),
    },
    assignment: {
      projectId: context.workIntent?.projectId ?? session?.projectId ?? null,
      issueId: context.issue.id,
      runId: context.run.id,
      executionId: execution.id,
      harnessSessionId: execution.harnessSessionId,
    },
    identity: {
      externalSessionId: session?.externalSessionId ?? null,
      harness: execution.harnessKey,
      model: execution.rawModelIdentifier,
      reasoning: execution.rawReasoningEffort,
    },
    presence,
    tasks: {
      total: context.taskCounts.total,
      completed: context.taskCounts.completed,
      inProgress: context.taskCounts.inProgress,
      blocked: context.taskCounts.blocked,
      stale,
    },
    run: {
      status: context.run.status,
      currentStep:
        context.steps.find((s) => s.status === 'running')?.title ?? null,
    },
    verification: {
      passed: null,
      failed: context.verification.failedChecks.length,
      pending: context.verification.pendingChecks.length,
    },
    development: {
      branchLinked,
      commitLinked,
      prLinked: Boolean(pr),
      branch: context.run.workingBranch,
      pr: pr?.url ?? null,
    },
    docs: {
      requirement: docsRequirement?.state ?? null,
      reason: docsRequirement?.reason ?? null,
    },
    obligations,
  }
}
