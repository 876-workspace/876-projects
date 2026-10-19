import {
  deriveAdmission,
  type AdmissionFacts,
  type AdmissionVerdict,
} from '@876/projects/admission'
import { LIVE_EXECUTION_TTL_SECONDS } from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import * as repository from './delivery.repository.js'
import { retrieveSessionRow } from '../harness-sessions/harness-session.service.js'
import type { HarnessSessionRow } from '../harness-sessions/harness-session.serializers.js'
import { findBindingByExecution } from '../runtime/runtime.binding.service.js'
import { retrieveObserver } from '../runtime/runtime.observer.service.js'
import { resolveRuntimeAdmissionEvidence } from '../runtime/runtime.evidence.service.js'

const TERMINAL_EXECUTION_STATUSES = new Set([
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
  'interrupted',
])

let breakerWarned = false

/**
 * Emergency breaker only (default on). Lets operators restore availability
 * during an admission-subsystem incident; every bypass is logged. This is
 * not a per-request degradation path and models cannot select it.
 */
export function isAdmissionEnforcementEnabled(): boolean {
  return process.env.PROJECTS_ADMISSION_ENFORCEMENT !== 'off'
}

/** v1 presence lease covering this exact execution, evaluated read-time. */
export function leaseCoversExecution(
  session: HarnessSessionRow | null,
  executionId: string,
  executionStatus: string,
  nowSec: number
): boolean {
  if (!session || session.status !== 'active' || executionStatus !== 'running')
    return false
  const metadata = session.metadata ?? {}
  const observed = metadata['leaseObservedAt']
  return (
    metadata['leaseExecutionId'] === executionId &&
    typeof observed === 'number' &&
    observed <= nowSec &&
    observed + LIVE_EXECUTION_TTL_SECONDS >= nowSec
  )
}

/**
 * Prove the §4.1 facts for one execution from session/execution/observer/
 * lease rows. Pure data assembly over repositories (tenantId in hand), so
 * every gate call site shares one derivation without import cycles.
 */
export async function resolveAdmissionFacts(
  tenantId: string,
  executionId: string,
  nowSec: number = nowUnixSeconds()
): Promise<
  ServiceResult<AdmissionFacts & { presenceObservedAt: number | null }>
> {
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const status = execution.status
  const lifecycle: AdmissionFacts['executionStatus'] =
    TERMINAL_EXECUTION_STATUSES.has(status)
      ? 'terminal'
      : status === 'queued'
        ? 'queued'
        : 'running'

  const session = execution.harnessSessionId
    ? await retrieveSessionRow(tenantId, execution.harnessSessionId)
    : null
  const binding = await findBindingByExecution(tenantId, executionId)
  const observer =
    binding && binding.endedAt === null
      ? await retrieveObserver(tenantId, binding.observerInstanceId)
      : null

  let bindingMismatch: AdmissionFacts['bindingMismatch'] = null
  if (execution.harnessSessionId && !session) {
    bindingMismatch = 'execution-session-mismatch'
  } else if (
    session &&
    session.status !== 'active' &&
    lifecycle === 'running'
  ) {
    bindingMismatch = 'execution-session-mismatch'
  } else if (
    session &&
    binding &&
    binding.harnessSessionId !== null &&
    binding.harnessSessionId !== session.id
  ) {
    bindingMismatch = 'execution-session-mismatch'
  } else if (
    session &&
    binding &&
    session.externalSessionId !== null &&
    binding.externalSessionId !== session.externalSessionId
  ) {
    bindingMismatch = 'native-session-mismatch'
  } else if (session) {
    const run = await repository.retrieveRun(tenantId, execution.runId)
    if (!run || run.projectId !== session.projectId)
      bindingMismatch = 'execution-session-mismatch'
  }

  const retired =
    (binding !== null && binding.endedAt !== null) ||
    (observer !== null && observer.stoppedAt !== null)
  const attached =
    binding !== null &&
    binding.endedAt === null &&
    observer !== null &&
    observer.stoppedAt === null

  const evidence = await resolveRuntimeAdmissionEvidence(
    tenantId,
    executionId,
    nowSec
  )
  const legacyLive = leaseCoversExecution(session, executionId, status, nowSec)
  const legacyObservedAt = session?.metadata?.leaseObservedAt

  return {
    data: {
      presenceObservedAt:
        Math.max(
          legacyLive && typeof legacyObservedAt === 'number'
            ? legacyObservedAt
            : 0,
          attached && observer?.lastHeartbeatAt != null
            ? Number(observer.lastHeartbeatAt)
            : 0
        ) || null,
      executionStatus: lifecycle,
      bindingMismatch,
      observerAttached: attached,
      observerHeartbeatAt:
        observer?.lastHeartbeatAt === null ||
        observer?.lastHeartbeatAt === undefined
          ? null
          : Number(observer.lastHeartbeatAt),
      observerIncarnationRetired: retired,
      legacyLeaseLive: legacyLive,
      guardProven: evidence.guardProven,
      guardBypassDetected: evidence.guardBypassDetected,
      enforcementLevel: evidence.enforcementLevel,
      harnessVersionCertified: evidence.harnessVersionCertified,
      processAlive: evidence.processAlive,
      credentialsUsable: evidence.credentialsUsable,
      hookState: evidence.hookState,
    },
    error: null,
  }
}

export type ExecutionAdmission = AdmissionVerdict & {
  presenceObservedAt: number | null
  admissionSegmentId: string | null
  executionId: string
  observedAt: number
}

/** Read-time admission projection for one execution. Nothing is stored. */
export async function deriveExecutionAdmission(
  tenantId: string,
  executionId: string,
  nowSec: number = nowUnixSeconds()
): Promise<ServiceResult<ExecutionAdmission>> {
  const facts = await resolveAdmissionFacts(tenantId, executionId, nowSec)
  if (facts.error) return facts
  const verdict = deriveAdmission(facts.data, nowSec)
  const evidence = await resolveRuntimeAdmissionEvidence(
    tenantId,
    executionId,
    nowSec
  )
  return {
    data: {
      ...verdict,
      presenceObservedAt:
        verdict.state === 'admitted' ? facts.data.presenceObservedAt : null,
      executionId,
      observedAt: nowSec,
      admissionSegmentId:
        verdict.state === 'admitted' ? evidence.admissionSegmentId : null,
    },
    error: null,
  }
}

/**
 * Gate for managed work-plane mutations (completion claims, verification
 * claims, run completion). Returns null when admitted, otherwise the
 * denial error carrying the exact state/reason for the caller to repair.
 */
export async function requireExecutionAdmission(
  tenantId: string,
  executionId: string,
  nowSec: number = nowUnixSeconds()
): Promise<ProjectsError | null> {
  if (!isAdmissionEnforcementEnabled()) {
    if (!breakerWarned) {
      breakerWarned = true
      getLogger('delivery-admission').warn(
        'admission enforcement breaker is off; work-plane mutations are ungated'
      )
    }
    return null
  }
  const admission = await deriveExecutionAdmission(
    tenantId,
    executionId,
    nowSec
  )
  if (admission.error) return admission.error
  if (admission.data.state === 'admitted') return null
  return getError('projects/admission-required', {
    details: {
      executionId,
      state: admission.data.state,
      reasonCode: admission.data.reasonCode,
      level: admission.data.level,
    },
  })
}
