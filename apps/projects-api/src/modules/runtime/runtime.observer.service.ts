import { createHash, randomBytes } from 'node:crypto'
import {
  computeObserverHealth,
  observerCapabilitiesSchema,
  type ObserverCapabilities,
} from '@876/projects/runtime/capabilities'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveObserverCapabilities } from './runtime.capabilities.js'
import { nativeHarnessKey } from './runtime.identity.js'
import {
  admitObserverWork,
  bindAdmittedObserver,
} from './runtime.admission.service.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, retrieveExecution } from '../delivery/index.js'
import * as repository from './runtime.repository.js'
import {
  serializeObserverStatus,
  serializeRuntimeObserver,
  type SerializedObserverStatus,
  type SerializedRuntimeObserver,
} from './runtime.serializers.js'
import {
  OBSERVER_CREDENTIAL_SCOPES,
  type MintObserverCredentialBody,
  type ObserverHeartbeatBody,
  type RegisterObserverBody,
} from './runtime.schemas.js'

export const OBSERVER_CREDENTIAL_PREFIX = 'pjrt_'
const DEFAULT_OBSERVER_CREDENTIAL_TTL_SECONDS = 4 * 3600

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export function hashObserverCredential(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

function capabilitiesFromRow(row: {
  capabilitiesJson: unknown
}): ObserverCapabilities {
  const parsed = observerCapabilitiesSchema.safeParse(row.capabilitiesJson)
  return parsed.success ? parsed.data : []
}

function sameObserverIntent(
  existing: { projectId: string | null; harnessKey: string },
  body: RegisterObserverBody
): boolean {
  return (
    existing.projectId === (body.projectId ?? null) &&
    existing.harnessKey === body.harnessKey
  )
}

/**
 * Observer row for admission gates. Cross-module callers read through
 * this instead of reaching into the module's repository.
 */
export async function retrieveObserver(
  tenantId: string,
  observerId: string
): Promise<repository.RuntimeObserverRow | null> {
  return repository.retrieveObserver(tenantId, observerId)
}

/**
 * Register an observer for a native session, or resume the existing
 * one. A resume carrying different identity is a competing observer
 * and conflicts: one live observer owns one native session.
 */
export async function registerObserver(
  organizationId: string,
  body: RegisterObserverBody
): Promise<ServiceResult<SerializedRuntimeObserver>> {
  body = { ...body, harnessKey: nativeHarnessKey(body.harnessKey) }
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const admission = await admitObserverWork(organizationId, body)
  if (admission.error) return { data: null, error: admission.error }

  const existing = await repository.findObserverBySession(
    tenantId,
    body.externalSessionId,
    body.harnessKey,
    body.adapterInstanceId
  )
  if (existing && existing.adapterInstanceId === body.adapterInstanceId) {
    if (existing.stoppedAt !== null)
      return {
        data: null,
        error: getError('projects/runtime-observer-conflict'),
      }
    if (!sameObserverIntent(existing, body))
      return {
        data: null,
        error: getError('projects/runtime-observer-conflict'),
      }
    const timestamp = now()
    const merged = resolveObserverCapabilities(
      body.harnessKey,
      body.harnessVersion ?? existing.harnessVersion,
      body.capabilities
    )
    const resumed = await repository.updateObserver(tenantId, existing.id, {
      harnessVersion: body.harnessVersion ?? existing.harnessVersion,
      capabilitiesJson: merged ?? existing.capabilitiesJson,
      health: merged.some((capability) => capability.expected)
        ? existing.health
        : 'unsupported',
      updatedAt: timestamp,
    })
    if (!resumed)
      return {
        data: null,
        error: getError('projects/runtime-observer-not-found'),
      }
    const bindingError = await bindAdmittedObserver(
      organizationId,
      tenantId,
      resumed.id,
      body,
      admission.data
    )
    if (bindingError) return { data: null, error: bindingError }
    return { data: serializeRuntimeObserver(resumed), error: null }
  }

  const timestamp = now()
  const capabilities = resolveObserverCapabilities(
    body.harnessKey,
    body.harnessVersion ?? null,
    body.capabilities
  )
  const row = await repository.createObserver({
    id: generateId('runtimeObserverInstance'),
    tenantId,
    projectId: body.projectId ?? null,
    externalSessionId: body.externalSessionId,
    harnessKey: body.harnessKey,
    harnessVersion: body.harnessVersion ?? null,
    adapterInstanceId:
      body.adapterInstanceId ?? generateId('runtimeObserverInstance'),
    capabilitiesJson: capabilities,
    health: capabilities.some((capability) => capability.expected)
      ? 'starting'
      : 'unsupported',
    lastHeartbeatAt: null,
    lastRecognizedEventAt: null,
    recognizedEventCount: 0,
    recognizedClassCounts: null,
    malformedEventCount: 0,
    startedAt: timestamp,
    stoppedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  const bindingError = await bindAdmittedObserver(
    organizationId,
    tenantId,
    row.id,
    body,
    admission.data
  )
  if (bindingError) return { data: null, error: bindingError }
  return { data: serializeRuntimeObserver(row), error: null }
}

/**
 * Refresh transport liveness; reported counters remain diagnostic only.
 * Health uses server-ingested evidence and canonical capabilities; corroborating
 * MCP activity is supplied by the caller so blind detection can tell
 * a silent observer from a quiet session.
 */
export async function recordObserverHeartbeat(
  organizationId: string,
  observerId: string,
  body: ObserverHeartbeatBody,
  corroboration: { hasMcpActivity: boolean; hasProcessActivity: boolean },
  credentialId?: string
): Promise<ServiceResult<SerializedRuntimeObserver>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const existing = await repository.retrieveObserver(tenantId, observerId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }

  const timestamp = now()
  const nowSeconds = Number(timestamp)
  if (body.admissionEvidence) {
    if (!credentialId)
      return {
        data: null,
        error: getError('projects/runtime-credential-invalid'),
      }
    const { recordRuntimeAdmissionEvidence } =
      await import('./runtime.evidence.service.js')
    const error = await recordRuntimeAdmissionEvidence(
      tenantId,
      observerId,
      credentialId,
      body.admissionEvidence,
      nowSeconds
    )
    if (error) return { data: null, error }
  }
  const health = computeObserverHealth({
    now: nowSeconds,
    stats: {
      recognizedEventsTotal: existing.recognizedEventCount,
      recognizedByClass:
        (existing.recognizedClassCounts as Record<string, number> | null) ?? {},
      malformedEventsTotal: existing.malformedEventCount,
      lastHeartbeatAt: nowSeconds,
      lastRecognizedEventAt:
        existing.lastRecognizedEventAt === null
          ? null
          : Number(existing.lastRecognizedEventAt),
    },
    capabilities: capabilitiesFromRow(existing),
    corroboration: { ...corroboration, hasOpenTurn: false },
    startedAt: Number(existing.startedAt),
    stoppedAt: null,
  })

  const updated = await repository.updateObserver(tenantId, observerId, {
    observerReportedStats: body,
    lastHeartbeatAt: timestamp,
    health,
    updatedAt: timestamp,
  })
  if (!updated)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }
  return { data: serializeRuntimeObserver(updated), error: null }
}

export type MintedObserverCredential = {
  id: string
  token: string
  scopes: string[]
  expiresAt: number
}

/**
 * Mint a short-lived observer credential. The raw token is returned
 * once; only its hash is stored. It grants runtime ingestion for the
 * observer's binding and nothing else.
 */
export async function mintObserverCredential(
  organizationId: string,
  observerId: string,
  body: MintObserverCredentialBody
): Promise<ServiceResult<MintedObserverCredential>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const observer = await repository.retrieveObserver(tenantId, observerId)
  if (!observer)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }

  if (observer.stoppedAt !== null)
    return {
      data: null,
      error: getError('projects/runtime-credential-invalid'),
    }
  const rawToken =
    OBSERVER_CREDENTIAL_PREFIX + randomBytes(32).toString('base64url')
  const nowSeconds = nowUnixSeconds()
  const expiresAt =
    nowSeconds + (body.ttlSeconds ?? DEFAULT_OBSERVER_CREDENTIAL_TTL_SECONDS)
  const row = await repository.createObserverCredential({
    id: generateId('runtimeObserverCredential'),
    tenantId,
    observerInstanceId: observer.id,
    tokenHash: hashObserverCredential(rawToken),
    scopes: [...OBSERVER_CREDENTIAL_SCOPES],
    expiresAt: toDbUnixSeconds(expiresAt),
    revokedAt: null,
    createdAt: toDbUnixSeconds(nowSeconds),
  })
  return {
    data: {
      id: row.id,
      token: rawToken,
      scopes: [...OBSERVER_CREDENTIAL_SCOPES],
      expiresAt,
    },
    error: null,
  }
}

export type ValidatedObserverCredential = {
  credentialId: string
  observerInstanceId: string
  tenantId: string
}

/**
 * Validate a presented observer credential: known hash, unexpired,
 * unrevoked, and owned by a live observer. Unknown and revoked share
 * one invalid outcome; expiry stays distinct so operators can rotate.
 */
export async function validateObserverCredential(
  organizationId: string,
  rawToken: string
): Promise<ServiceResult<ValidatedObserverCredential>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const invalid = {
    data: null,
    error: getError('projects/runtime-credential-invalid'),
  }
  const row = await repository.findCredentialByHash(
    tenantId,
    hashObserverCredential(rawToken)
  )
  if (!row || row.revokedAt !== null) return invalid
  if (row.expiresAt <= toDbUnixSeconds(nowUnixSeconds()))
    return {
      data: null,
      error: getError('projects/runtime-credential-expired'),
    }
  // Defense in depth: mint fixes the scope set, but validation must not
  // trust the row shape alone. A credential without the ingestion scope
  // can never authorize the ingestion routes.
  const scopes = Array.isArray(row.scopes) ? row.scopes : []
  if (!scopes.includes(OBSERVER_CREDENTIAL_SCOPES[0])) return invalid
  const observer = await repository.retrieveObserver(
    tenantId,
    row.observerInstanceId
  )
  if (!observer || observer.stoppedAt !== null)
    return {
      data: null,
      error: getError('projects/runtime-credential-invalid'),
    }
  return {
    data: {
      credentialId: row.id,
      observerInstanceId: row.observerInstanceId,
      tenantId,
    },
    error: null,
  }
}

export async function revokeObserverCredential(
  organizationId: string,
  credentialId: string
): Promise<ServiceResult<{ revoked: boolean }>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const revoked = await repository.revokeObserverCredential(
    tenantId,
    credentialId,
    now()
  )
  return { data: { revoked }, error: null }
}

export async function stopObserver(
  organizationId: string,
  observerId: string
): Promise<ServiceResult<SerializedRuntimeObserver>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const timestamp = now()
  const updated = await repository.updateObserver(tenantId, observerId, {
    stoppedAt: timestamp,
    health: 'stopped',
    updatedAt: timestamp,
  })
  if (!updated)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }
  return { data: serializeRuntimeObserver(updated), error: null }
}

/**
 * Observer health for one execution, resolved through its latest
 * session binding. Executions without any binding report a null
 * observer — unbound, not unhealthy.
 */
export async function getExecutionObserverStatus(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<SerializedObserverStatus>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const executionResolution = await retrieveExecution(
    organizationId,
    executionId
  )
  if (executionResolution.error !== null)
    return { data: null, error: executionResolution.error }
  const binding = await repository.findBindingByExecution(tenantId, executionId)
  const projection = await repository.retrieveProjection(tenantId, executionId)
  if (!binding)
    return {
      data: serializeObserverStatus(executionId, null, null, projection),
      error: null,
    }
  const observer = await repository.retrieveObserver(
    tenantId,
    binding.observerInstanceId
  )
  return {
    data: serializeObserverStatus(
      executionId,
      observer,
      binding.bindingGeneration,
      projection
    ),
    error: null,
  }
}
