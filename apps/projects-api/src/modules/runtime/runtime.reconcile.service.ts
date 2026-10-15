import type { RunStatus } from '@876/projects/contracts'
import { observedExecutionLease } from '@876/projects/guidance'
import {
  computeExecutionDisplayState,
  DEFAULT_DISPLAY_STATE_POLICY,
  nativeSessionStateSchema,
  observerHealthSchema,
  type DisplayStatePolicy,
  type ExecutionDisplayState,
} from '@876/projects/runtime/display-state'

import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  getCompactRunContext,
  isTerminalExecutionStatus,
  isTerminalRunStatus,
  listExecutions,
  listRunActivity,
  recordDeliveryEvent,
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
} from '../delivery/index.js'
import { retrieveSession } from '../harness-sessions/index.js'
import { claimBindingForExecution } from './runtime.binding.service.js'
import * as repository from './runtime.repository.js'
import { nativeHarnessKey } from './runtime.identity.js'
import { serializeRuntimeProjection } from './runtime.serializers.js'

export type ReconciliationFindingCode =
  | 'missing-binding'
  | 'unconfirmed-abandoned'
  | 'terminal-with-live-observer'
  | 'telemetry-blind-suspect'
  | 'shadow-mismatch'
  | 'verification-obligation-pending'

export type ReconciliationFinding = {
  executionId: string
  runId: string
  code: ReconciliationFindingCode
  detail: string
  healed: boolean
  /** False for dry runs and for findings already reported recently. */
  reported: boolean
  metadata: Record<string, unknown>
}

export type ReconcileExecutionResult = {
  executionId: string
  findings: ReconciliationFinding[]
  skippedRules: string[]
}

export type ReconcileScopeResult = {
  executions: ReconcileExecutionResult[]
  findingCount: number
  healedCount: number
  reportedCount: number
}

const LIVE_OBSERVER_HEALTH = new Set(['starting', 'healthy', 'degraded'])
const V2_LOST_STATES: ReadonlySet<ExecutionDisplayState> = new Set([
  'telemetry-lost',
  'unconfirmed-abandoned',
])
const V2_WORKING_STATES: ReadonlySet<ExecutionDisplayState> = new Set([
  'working',
  'verifying',
])
const FINDING_DEDUP_SECONDS = 24 * 3600

function maxSignal(
  ...candidates: Array<number | null | undefined>
): number | null {
  let best: number | null = null
  for (const candidate of candidates) {
    if (candidate == null) continue
    if (best == null || candidate > best) best = candidate
  }
  return best
}

export async function reconcileExecution(
  organizationId: string,
  executionId: string,
  options: {
    dryRun?: boolean
    policy?: DisplayStatePolicy
    now?: number
  } = {}
): Promise<ServiceResult<ReconcileExecutionResult>> {
  const dryRun = options.dryRun ?? true
  const policy = options.policy ?? DEFAULT_DISPLAY_STATE_POLICY
  const now = options.now ?? nowUnixSeconds()
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const execution = await retrieveExecution(organizationId, executionId)
  if (execution.error !== null) return { data: null, error: execution.error }
  const run = await retrieveRun(organizationId, execution.data.runId)
  if (run.error !== null) return { data: null, error: run.error }

  const sessionId = execution.data.harnessSessionId
  const session = sessionId
    ? ((await retrieveSession(organizationId, sessionId)).data ?? null)
    : null
  const projectionRow = await repository.retrieveProjection(
    tenantId,
    execution.data.id
  )
  const projection = projectionRow
    ? serializeRuntimeProjection(projectionRow)
    : null
  const binding = await repository.findBindingByExecution(
    tenantId,
    execution.data.id
  )
  const observer = binding
    ? await repository.retrieveObserver(tenantId, binding.observerInstanceId)
    : session?.externalSessionId && session.harnessKey
      ? await repository.findObserverBySession(
          tenantId,
          session.externalSessionId,
          nativeHarnessKey(session.harnessKey)
        )
      : null

  const findings: ReconciliationFinding[] = []
  const skippedRules: string[] = []
  const finding = (
    code: ReconciliationFindingCode,
    detail: string,
    metadata: Record<string, unknown> = {}
  ) => {
    findings.push({
      executionId: execution.data.id,
      runId: run.data.id,
      code,
      detail,
      healed: false,
      reported: false,
      metadata,
    })
  }

  const terminalExecution = isTerminalExecutionStatus(execution.data.status)
  const terminalRun = isTerminalRunStatus(run.data.status)

  // R1 — missing binding: a live native session linked to a nonterminal
  // execution with no runtime binding. This is the only rule that heals:
  // claiming creates a new immutable generation without rewriting
  // source identity. Never heals terminal executions.
  if (
    !terminalExecution &&
    session &&
    session.status === 'active' &&
    session.externalSessionId
  ) {
    const boundToExecution =
      binding?.executionId === execution.data.id &&
      binding.externalSessionId === session.externalSessionId
    if (!boundToExecution) {
      const entry: ReconciliationFinding = {
        executionId: execution.data.id,
        runId: run.data.id,
        code: 'missing-binding',
        detail: `Session ${session.id} is linked to a nonterminal execution with no runtime binding.`,
        healed: false,
        reported: false,
        metadata: {
          harnessSessionId: session.id,
          externalSessionId: session.externalSessionId,
        },
      }
      if (!dryRun) {
        const claimed = await claimBindingForExecution(
          organizationId,
          session.externalSessionId,
          {
            executionId: execution.data.id,
            harnessSessionId: session.id,
          }
        )
        if (claimed.error !== null) {
          entry.detail += ` Heal failed: ${claimed.error.message ?? claimed.error.code}.`
          entry.metadata.healError = claimed.error.code
        } else {
          entry.healed = true
          entry.metadata.bindingGeneration =
            claimed.data.binding.bindingGeneration
          entry.metadata.bindingReused = claimed.data.reused
        }
      }
      findings.push(entry)
    }
  }

  // Shared v1/v2 evidence for the remaining rules.
  const v1 = observedExecutionLease(execution.data, session, now)
  const observerHealth = observerHealthSchema.safeParse(
    projection?.observerHealth
  )
  const nativeSessionState = nativeSessionStateSchema.safeParse(
    projection?.nativeSessionState
  )
  const v2 = computeExecutionDisplayState(
    {
      now,
      executionStatus: execution.data.status,
      runStatus: run.data.status as RunStatus,
      blocked: run.data.status === 'blocked',
      // Milestone-level pause is a delivery-scope concern the reconciler
      // cannot see cheaply; shadow findings stay review-only.
      paused: false,
      declaredWaitUntil: run.data.declaredWait?.expectedUntil ?? null,
      leaseLive: v1.state === 'live',
      leaseObservedAt: v1.leaseObservedAt,
      leaseExpiresAt: v1.expiresAt,
      lastActivityAt: maxSignal(
        session?.lastSeenAt,
        projection?.lastRuntimeEventAt,
        projection?.lastMcpActivityAt,
        execution.data.updatedAt
      ),
      sessionActive: session?.status === 'active',
      sessionExists: sessionId != null,
      presenceFailure: null,
      runStartedAt: run.data.startedAt,
      verificationAt: null,
      approvalRequestedAt: projection?.approvalRequestedAt ?? null,
      quotaExhaustedAt: projection?.quotaExhaustedAt ?? null,
      openTurnStartedAt: projection?.openTurnStartedAt ?? null,
      lastRuntimeEventAt: projection?.lastRuntimeEventAt ?? null,
      observerHealth: observerHealth.success ? observerHealth.data : null,
      nativeSessionState: nativeSessionState.success
        ? nativeSessionState.data
        : null,
    },
    policy
  )

  // R2 — abandonment: running work with no observed signal of any kind
  // inside the abandonment horizon. Surfaces attention only; there is
  // no edge from here to a terminal Projects state (P3). Off until
  // tAbandon is measured from baselines.
  if (policy.tAbandon == null) {
    skippedRules.push('unconfirmed-abandoned: tAbandon unset')
  } else if (
    execution.data.status === 'running' &&
    !terminalRun &&
    v1.state !== 'live'
  ) {
    const lastSignal = maxSignal(
      projection?.lastRuntimeEventAt,
      projection?.lastMcpActivityAt,
      v1.leaseObservedAt
    )
    if (lastSignal == null || now - lastSignal > policy.tAbandon) {
      finding(
        'unconfirmed-abandoned',
        'Projects still says this work is open, but 876 has not observed runtime evidence within the abandonment horizon.',
        {
          lastSignalAt: lastSignal,
          horizonSeconds: policy.tAbandon,
        }
      )
    }
  }

  // R3 — a terminal execution whose observer still reports live. The
  // observer should drain: finding only, never an automatic stop, so
  // in-flight final events are not dropped by credential invalidation.
  if (terminalExecution && observer && observer.stoppedAt === null) {
    const heartbeatAt =
      observer.lastHeartbeatAt === null
        ? null
        : Number(observer.lastHeartbeatAt)
    if (
      LIVE_OBSERVER_HEALTH.has(observer.health) &&
      heartbeatAt !== null &&
      now - heartbeatAt <= policy.tLost
    ) {
      finding(
        'terminal-with-live-observer',
        'Execution is terminal but its observer still reports live; it should drain, not accept new bindings.',
        {
          observerHealth: observer.health,
          lastHeartbeatAt: heartbeatAt,
        }
      )
    }
  }

  // R4 — blind suspect: corroborating MCP activity exists, the observer
  // is old enough to have seen work, and it recognized nothing. Gated
  // on tLost (not the unmeasured tBlind) with a strict zero count so
  // the signal stays strong without baselines.
  if (
    execution.data.status === 'running' &&
    observer &&
    observer.recognizedEventCount === 0 &&
    projection?.lastMcpActivityAt != null &&
    now - projection.lastMcpActivityAt <= policy.tLost &&
    now - Number(observer.startedAt) > policy.tLost &&
    (projection.coverage?.missingClasses.length ?? 0) > 0
  ) {
    finding(
      'telemetry-blind-suspect',
      'MCP activity corroborates an active execution whose observer recognized zero runtime events.',
      {
        lastMcpActivityAt: projection.lastMcpActivityAt,
        missingClasses: projection.coverage?.missingClasses ?? [],
      }
    )
  }

  // R5 — shadow compare: v1 lease liveness against the v2 display
  // state. Both directions are review findings, not alarms: v1-live
  // with v2-lost means a stale lease, while v1-offline with v2-working
  // is v2 proving work the lease plane misses.
  if (v1.state === 'live' && V2_LOST_STATES.has(v2.state)) {
    finding(
      'shadow-mismatch',
      'v1 lease claims live while the v2 runtime plane sees lost telemetry.',
      {
        direction: 'v1-live-v2-lost',
        v1: v1.state,
        v2: v2.state,
        reasonCode: v2.reasonCode,
      }
    )
  } else if (
    v1.state === 'offline' &&
    execution.data.status === 'running' &&
    V2_WORKING_STATES.has(v2.state)
  ) {
    finding(
      'shadow-mismatch',
      'v2 runtime telemetry proves working that the v1 lease plane cannot see.',
      {
        direction: 'v1-offline-v2-working',
        v1: v1.state,
        v2: v2.state,
        reasonCode: v2.reasonCode,
      }
    )
  }

  // R6 — Run verifying with runtime activity but outstanding
  // verification records: the semantic obligation stays pending.
  if (run.data.status === 'verifying') {
    const context = await getCompactRunContext(organizationId, run.data.id)
    if (context.error !== null) {
      skippedRules.push('verification-obligation-pending: context unavailable')
    } else {
      const outstanding =
        context.data.verification.pendingChecks.length +
        context.data.verification.failedChecks.length
      const runtimeActive =
        projection?.openTurnId != null ||
        (projection?.lastRuntimeEventAt != null &&
          now - projection.lastRuntimeEventAt <= policy.tActive)
      if (outstanding > 0 && runtimeActive) {
        finding(
          'verification-obligation-pending',
          'Runtime activity continues while verification records stay outstanding; semantic verification cannot be satisfied by telemetry.',
          {
            pendingChecks: context.data.verification.pendingChecks.length,
            failedChecks: context.data.verification.failedChecks.length,
          }
        )
      }
    }
  }

  // Report findings as delivery events unless this is a dry run.
  // Re-reporting is deduplicated: the same finding for the same
  // execution is not re-emitted within 24 hours.
  if (!dryRun && findings.length > 0) {
    const recent = await listRunActivity(organizationId, run.data.id, {
      limit: 50,
    })
    const seen = new Set<string>()
    if (recent.error === null) {
      for (const item of recent.data.items) {
        if (
          item.eventType !== 'execution.reconciliation-finding' ||
          item.subjectId !== execution.data.id
        )
          continue
        const code = (item.metadata as Record<string, unknown> | null)?.finding
        if (
          typeof code === 'string' &&
          now - item.occurredAt <= FINDING_DEDUP_SECONDS
        )
          seen.add(code)
      }
    }
    for (const entry of findings) {
      if (seen.has(entry.code)) continue
      const recorded = await recordDeliveryEvent(tenantId, {
        projectId: run.data.projectId,
        issueId: run.data.issueId,
        runId: run.data.id,
        subjectType: 'execution',
        subjectId: entry.executionId,
        executionId: entry.executionId,
        eventType: 'execution.reconciliation-finding',
        actorType: 'system',
        metadata: {
          finding: entry.code,
          healed: entry.healed,
          detail: entry.detail,
          ...entry.metadata,
        },
      })
      if (recorded.error === null) {
        entry.reported = true
        seen.add(entry.code)
      }
    }
  }

  return {
    data: { executionId: execution.data.id, findings, skippedRules },
    error: null,
  }
}

export async function reconcileScope(
  organizationId: string,
  scope: {
    runId?: string
    executionIds?: string[]
    dryRun?: boolean
  }
): Promise<ServiceResult<ReconcileScopeResult>> {
  if (!scope.runId && !scope.executionIds?.length)
    return {
      data: null,
      error: getError('projects/reconcile-scope-required'),
    }
  let executionIds = scope.executionIds ?? []
  if (scope.runId) {
    const listed = await listExecutions(organizationId, scope.runId)
    if (listed.error !== null) return { data: null, error: listed.error }
    const byRun = listed.data.map((execution) => execution.id)
    executionIds = [...new Set([...executionIds, ...byRun])]
  }
  const executions: ReconcileExecutionResult[] = []
  for (const executionId of executionIds.slice(0, 50)) {
    const result = await reconcileExecution(organizationId, executionId, {
      dryRun: scope.dryRun,
    })
    // One unreadable execution must not abort the scope; surface it as
    // a skipped rule entry so the gap stays visible.
    if (result.error !== null) {
      executions.push({
        executionId,
        findings: [],
        skippedRules: [`reconcile: ${result.error.code}`],
      })
      continue
    }
    executions.push(result.data)
  }
  return {
    data: {
      executions,
      findingCount: executions.reduce(
        (total, entry) => total + entry.findings.length,
        0
      ),
      healedCount: executions.reduce(
        (total, entry) =>
          total + entry.findings.filter((entry) => entry.healed).length,
        0
      ),
      reportedCount: executions.reduce(
        (total, entry) =>
          total + entry.findings.filter((entry) => entry.reported).length,
        0
      ),
    },
    error: null,
  }
}
