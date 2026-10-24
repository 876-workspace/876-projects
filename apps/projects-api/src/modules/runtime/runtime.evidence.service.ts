import {
  deriveAdmission,
  runtimeAdmissionEvidenceSchema,
  type RuntimeAdmissionEvidence,
} from '@876/projects/admission'
import { RUNTIME_CAPABILITY_REVISION } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './runtime.evidence.repository.js'
import * as observers from './runtime.repository.js'

/**
 * Pin the supervisor-reported host and harness version onto the live
 * binding. A pinned host that changes is a different machine, not an
 * update, so the attach fails instead of migrating the binding.
 */
export async function bindEvidenceIdentity(
  tenantId: string,
  executionId: string,
  hostIdentity: string | null,
  harnessVersion: string | null
) {
  const binding = await observers.findBindingByExecution(tenantId, executionId)
  if (!binding || binding.endedAt !== null) return false
  if (binding.hostIdentity && binding.hostIdentity !== hostIdentity)
    return false
  await observers.updateBindingIdentity(
    tenantId,
    binding.id,
    hostIdentity,
    harnessVersion
  )
  return true
}

export async function resolveRuntimeAdmissionEvidence(
  tenantId: string,
  executionId: string,
  now: number
) {
  const [stored, binding] = await Promise.all([
    repository.readEvidence(tenantId, executionId),
    observers.findBindingByExecution(tenantId, executionId),
  ])
  const facts = stored.latest?.facts ?? null
  const matches =
    facts !== null &&
    binding !== null &&
    binding.endedAt === null &&
    binding.observerInstanceId === stored.latest?.observerId &&
    binding.harnessSessionId === facts.harnessSessionId &&
    binding.externalSessionId === facts.nativeSessionId &&
    binding.hostIdentity === facts.hostIdentity &&
    binding.harnessVersion === facts.harnessVersion &&
    facts.capabilityRevision === RUNTIME_CAPABILITY_REVISION
  const observer = binding
    ? await observers.retrieveObserver(tenantId, binding.observerInstanceId)
    : null
  const credentialsUsable =
    matches && binding && facts
      ? await repository.credentialIsUsable(
          tenantId,
          binding.observerInstanceId,
          facts.observerIncarnation,
          now
        )
      : null
  const certification =
    observer && facts
      ? await repository.readCertification(
          tenantId,
          observer.harnessKey,
          facts.harnessVersion
        )
      : null
  return {
    guardProven:
      matches &&
      facts.guardHelloSeen &&
      facts.guardPreToolSeen &&
      credentialsUsable === true,
    guardBypassDetected: stored.bypass,
    enforcementLevel:
      certification?.level ?? (observer ? ('L1' as const) : ('L0' as const)),
    harnessVersionCertified: certification !== null,
    processAlive: matches ? facts.processAlive : null,
    credentialsUsable,
    hookState: matches ? facts.hookState : null,
    admissionSegmentId:
      stored.segment?.state === 'admitted' &&
      !stored.segment.bypassDetected &&
      Number(stored.segment.coveredUntil) >= now &&
      matches &&
      credentialsUsable === true
        ? stored.segment.id
        : null,
    evidenceMatches: matches,
  }
}

/** The presenting credential, never a body assertion, chooses the incarnation. */
export async function recordRuntimeAdmissionEvidence(
  tenantId: string,
  observerId: string,
  credentialId: string,
  input: RuntimeAdmissionEvidence,
  now = nowUnixSeconds()
) {
  const facts = runtimeAdmissionEvidenceSchema.parse(input)
  const [binding, observer] = await Promise.all([
    observers.findBindingByExecution(tenantId, facts.executionId),
    observers.retrieveObserver(tenantId, observerId),
  ])
  if (
    !binding ||
    !observer ||
    observer.stoppedAt !== null ||
    binding.endedAt !== null ||
    binding.observerInstanceId !== observerId ||
    facts.observerIncarnation !== credentialId ||
    binding.harnessSessionId !== facts.harnessSessionId ||
    binding.externalSessionId !== facts.nativeSessionId ||
    binding.hostIdentity !== facts.hostIdentity ||
    binding.harnessVersion !== facts.harnessVersion ||
    observer.harnessVersion !== facts.harnessVersion ||
    facts.capabilityRevision !== RUNTIME_CAPABILITY_REVISION ||
    !(await repository.credentialIsUsable(
      tenantId,
      observerId,
      credentialId,
      now
    ))
  )
    return getError('projects/runtime-binding-invalid')
  const cert = await repository.readCertification(
    tenantId,
    observer.harnessKey,
    facts.harnessVersion
  )
  const verdict = deriveAdmission(
    {
      executionStatus: 'running',
      bindingMismatch: null,
      observerAttached: true,
      observerHeartbeatAt: now,
      observerIncarnationRetired: false,
      legacyLeaseLive: false,
      guardProven: facts.guardHelloSeen && facts.guardPreToolSeen,
      guardBypassDetected: facts.guardBypassDetected,
      enforcementLevel: cert?.level ?? 'L1',
      harnessVersionCertified: cert !== null,
      processAlive: facts.processAlive,
      credentialsUsable: true,
      hookState: facts.hookState,
    },
    now
  )
  const accepted = await repository.recordEvidence(
    tenantId,
    observerId,
    facts,
    now,
    verdict
  )
  return accepted ? null : getError('projects/runtime-binding-invalid')
}

export async function verifyAdmissionSegment(
  tenantId: string,
  executionId: string,
  segmentId: string,
  committedAt: number
) {
  const [segment, evidence] = await Promise.all([
    repository.findSegment(tenantId, executionId, segmentId),
    repository.readEvidence(tenantId, executionId),
  ])
  if (
    !segment ||
    segment.state !== 'admitted' ||
    segment.level === 'L0' ||
    segment.bypassDetected ||
    evidence.bypass
  )
    return false
  return (
    Number(segment.startedAt) <= committedAt &&
    Number(segment.coveredUntil) >= committedAt &&
    (segment.endedAt === null || Number(segment.endedAt) >= committedAt)
  )
}
