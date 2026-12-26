import { createHash, randomBytes } from 'node:crypto'
import {
  computeObserverHealth,
  observerCapabilitiesSchema,
  type ObserverCapabilities,
} from '@876/projects/runtime/capabilities'
import { getError } from '../../http/errors.js'
import {
  tenantFieldError,
  withErrorField,
  type ServiceResult,
} from '../../http/result.js'
import { resolveObserverCapabilities } from './runtime.capabilities.js'
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import {
  claimBindingForExecution,
  resolveIngestBinding,
} from './runtime.binding.service.js'
import { generateId } from '../../platform/ids.js'
import { memoizeRequest } from '../../platform/request-memo.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
} from '../delivery/index.js'
import { retrieveSession } from '../harness-sessions/index.js'
import * as repository from './runtime.repository.js'
import {
  serializeRuntimeObserver,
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

/**
 * Whether a resume names another project. One that names none has not stated
 * it: a daemon resumes the observer a launch registered with its project.
 */
function namesAnotherProject(
  existing: { projectId: string | null },
  body: RegisterObserverBody
): boolean {
  return body.projectId != null && existing.projectId !== body.projectId
}

function sameObserverIntent(
  existing: { projectId: string | null; harnessKey: string },
  body: RegisterObserverBody
): boolean {
  return (
    !namesAnotherProject(existing, body) &&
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
 * Verify target existence and identity within this tenant before creating
 * or resuming an observer. Observation records work already happening and
 * never checks work-mutation authorization.
 */
async function validateObserverTarget(
  organizationId: string,
  body: RegisterObserverBody
) {
  let executionProjectId: string | null = null
  if (body.executionId) {
    const execution = await retrieveExecution(organizationId, body.executionId)
    if (execution.error)
      return withErrorField(
        execution.error,
        'executionId',
        `executionId "${body.executionId}" was not found.`
      )
    const run = await retrieveRun(organizationId, execution.data.runId)
    if (run.error)
      return withErrorField(
        run.error,
        'executionId',
        `Run "${execution.data.runId}" for executionId "${body.executionId}" was not found.`
      )
    executionProjectId = run.data.projectId
    if (body.projectId != null && run.data.projectId !== body.projectId)
      return getError('projects/runtime-cross-session-denied', {
        param: 'projectId',
        message: `projectId "${body.projectId}" does not match execution "${body.executionId}" (project "${run.data.projectId}").`,
        description: `Expected projectId ${run.data.projectId}.`,
      })
    if (
      execution.data.harnessKey != null &&
      harnessCatalogKey(execution.data.harnessKey) !==
        harnessCatalogKey(body.harnessKey)
    )
      return getError('projects/runtime-cross-session-denied', {
        param: 'harnessKey',
        message: `harnessKey "${body.harnessKey}" does not match execution "${body.executionId}".`,
        description: `Expected harnessKey ${harnessCatalogKey(execution.data.harnessKey)}.`,
      })
  }
  if (body.harnessSessionId) {
    const session = await retrieveSession(organizationId, body.harnessSessionId)
    if (session.error)
      return withErrorField(
        session.error,
        'harnessSessionId',
        `Harness session "${body.harnessSessionId}" referenced by harnessSessionId was not found.`
      )
    if (
      session.data.externalSessionId !== null &&
      session.data.externalSessionId !== body.externalSessionId
    )
      return getError('projects/runtime-cross-session-denied', {
        param: 'externalSessionId',
        message: `externalSessionId "${body.externalSessionId}" does not match harness session "${body.harnessSessionId}".`,
        description: `Expected externalSessionId ${session.data.externalSessionId}.`,
      })
    if (
      body.projectId != null &&
      session.data.projectId !== null &&
      session.data.projectId !== body.projectId
    )
      return getError('projects/runtime-cross-session-denied', {
        param: 'projectId',
        message: `projectId "${body.projectId}" does not match harness session "${body.harnessSessionId}".`,
        description: `Expected projectId ${session.data.projectId}.`,
      })
    if (
      executionProjectId !== null &&
      session.data.projectId !== null &&
      session.data.projectId !== executionProjectId
    )
      return getError('projects/runtime-cross-session-denied', {
        param: 'harnessSessionId',
        message: `harnessSessionId "${body.harnessSessionId}" belongs to project "${session.data.projectId}", which differs from execution "${body.executionId}" project "${executionProjectId}".`,
        description: `Expected projectId ${executionProjectId}.`,
      })
    if (
      session.data.harnessKey !== null &&
      harnessCatalogKey(session.data.harnessKey) !==
        harnessCatalogKey(body.harnessKey)
    )
      return getError('projects/runtime-cross-session-denied', {
        param: 'harnessKey',
        message: `harnessKey "${body.harnessKey}" does not match harness session "${body.harnessSessionId}".`,
        description: `Expected harnessKey ${harnessCatalogKey(session.data.harnessKey)}.`,
      })
  }
  return null
}

async function bindRegisteredObserver(
  organizationId: string,
  tenantId: string,
  observer: repository.RuntimeObserverRow,
  body: RegisterObserverBody
) {
  if (!body.executionId && !body.harnessSessionId) return null
  const identity =
    body.machineId !== undefined || body.harnessVersion !== undefined
      ? {
          ...(body.machineId !== undefined
            ? { machineId: body.machineId }
            : {}),
          ...(body.harnessVersion !== undefined
            ? { harnessVersion: body.harnessVersion }
            : {}),
        }
      : undefined
  const binding = identity
    ? await resolveIngestBinding(
        tenantId,
        observer,
        body.projectId ?? null,
        body.externalSessionId,
        identity
      )
    : await resolveIngestBinding(
        tenantId,
        observer,
        body.projectId ?? null,
        body.externalSessionId
      )
  if (!binding)
    return getError('projects/runtime-binding-invalid', {
      param: 'externalSessionId',
      message: `externalSessionId "${body.externalSessionId}" could not resolve a live runtime session binding.`,
      description: 'No live runtime observer binding could be resolved.',
    })
  if (body.executionId) {
    const claim = await claimBindingForExecution(
      organizationId,
      body.externalSessionId,
      {
        executionId: body.executionId,
        harnessSessionId: body.harnessSessionId,
        ...(body.machineId !== undefined ? { machineId: body.machineId } : {}),
        ...(body.harnessVersion !== undefined
          ? { harnessVersion: body.harnessVersion }
          : {}),
      },
      body.harnessKey
    )
    if (claim.error) return claim.error
  }
  return null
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
  body = { ...body, harnessKey: harnessCatalogKey(body.harnessKey) }
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return {
      data: null,
      error: tenantFieldError(tenantResolution.error, organizationId),
    }
  const tenantId = tenantResolution.data.id

  const targetError = await validateObserverTarget(organizationId, body)
  if (targetError) return { data: null, error: targetError }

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
        error: getError('projects/runtime-observer-conflict', {
          param: 'adapterInstanceId',
          message: `adapterInstanceId "${existing.adapterInstanceId}" belongs to stopped observer ${existing.id}; register with a new adapterInstanceId.`,
          description: `Observer ${existing.id} for adapterInstanceId ${existing.adapterInstanceId} has already stopped.`,
        }),
      }
    if (!sameObserverIntent(existing, body)) {
      const conflictParam = namesAnotherProject(existing, body)
        ? 'projectId'
        : 'harnessKey'
      const reason =
        conflictParam === 'projectId'
          ? `projectId "${body.projectId}" conflicts with existing observer ${existing.id} (projectId "${existing.projectId ?? 'null'}").`
          : `harnessKey "${body.harnessKey}" conflicts with existing observer ${existing.id} (harnessKey "${existing.harnessKey}").`
      return {
        data: null,
        error: getError('projects/runtime-observer-conflict', {
          param: conflictParam,
          message: reason,
          description: reason,
        }),
      }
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
        error: getError('projects/runtime-observer-not-found', {
          param: 'adapterInstanceId',
          message: `Observer ${existing.id} for adapterInstanceId "${existing.adapterInstanceId}" could not be resumed.`,
          description: `Observer ${existing.id} was not found during resume.`,
        }),
      }
    const bindingError = await bindRegisteredObserver(
      organizationId,
      tenantId,
      resumed,
      body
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
  const bindingError = await bindRegisteredObserver(
    organizationId,
    tenantId,
    row,
    body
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
    return {
      data: null,
      error: tenantFieldError(tenantResolution.error, organizationId),
    }
  const tenantId = tenantResolution.data.id

  const existing = await repository.retrieveObserver(tenantId, observerId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found', {
        param: 'observerId',
        message: `observerId "${observerId}" was not found.`,
        description: `Runtime observer ${observerId} was not found.`,
      }),
    }

  return refreshObserverHealth(existing, body, corroboration)
}

/** Records that an observer was heard, on the row the caller just read. */
export async function refreshObserverHealth(
  existing: repository.RuntimeObserverRow,
  body: ObserverHeartbeatBody,
  corroboration: { hasMcpActivity: boolean; hasProcessActivity: boolean }
): Promise<ServiceResult<SerializedRuntimeObserver>> {
  const timestamp = now()
  const nowSeconds = Number(timestamp)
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

  const updated = await repository.updateObserver(
    existing.tenantId,
    existing.id,
    {
      observerReportedStats: body,
      lastHeartbeatAt: timestamp,
      health,
      updatedAt: timestamp,
    }
  )
  if (!updated)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found', {
        param: 'observerId',
        message: `observerId "${existing.id}" was not found.`,
        description: `Runtime observer ${existing.id} was not found.`,
      }),
    }
  return { data: serializeRuntimeObserver(updated), error: null }
}

export type MintedObserverCredential = {
  id: string
  token: string
  scopes: string[]
  expiresAt: number
  /** An older API does not say this, and then a tool sends no log records. */
  acceptsLogs: true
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
    return {
      data: null,
      error: tenantFieldError(tenantResolution.error, organizationId),
    }
  const tenantId = tenantResolution.data.id

  const observer = await repository.retrieveObserver(tenantId, observerId)
  if (!observer)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found', {
        param: 'observerId',
        message: `observerId "${observerId}" was not found.`,
        description: `Runtime observer ${observerId} was not found.`,
      }),
    }

  if (observer.stoppedAt !== null)
    return {
      data: null,
      error: getError('projects/runtime-credential-invalid', {
        param: 'observerId',
        message: `observerId "${observerId}" has already stopped and cannot mint credentials.`,
        description: `Runtime observer ${observerId} is stopped.`,
      }),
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
      acceptsLogs: true,
    },
    error: null,
  }
}

export type ValidatedObserverCredential = {
  credentialId: string
  observerInstanceId: string
  tenantId: string
  /** As it stood when the credential was checked. */
  observer: repository.RuntimeObserverRow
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
  // The route guard and the service it guards both ask within one request.
  return memoizeRequest(
    `observer-credential:${organizationId}:${hashObserverCredential(rawToken)}`,
    () => readObserverCredential(organizationId, rawToken)
  )
}

async function readObserverCredential(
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
      observer,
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
    return {
      data: null,
      error: tenantFieldError(tenantResolution.error, organizationId),
    }
  const tenantId = tenantResolution.data.id
  const revoked = await repository.revokeObserverCredential(
    tenantId,
    credentialId,
    now()
  )
  return { data: { revoked }, error: null }
}
