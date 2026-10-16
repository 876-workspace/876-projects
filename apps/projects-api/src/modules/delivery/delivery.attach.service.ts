import { RUNTIME_CAPABILITY_REVISION } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { verifyDelegationToken } from './delivery.delegation-service.js'
import { retrieveExecution } from './delivery.execution-service.js'
import { resolveEnabledTenant } from './delivery.service.js'
import { nativeHarnessKey } from '../runtime/runtime.identity.js'
import { bindEvidenceIdentity } from '../runtime/runtime.evidence.service.js'
import { endSupersededExecutionBinding } from '../runtime/runtime.binding.service.js'
import {
  mintObserverCredential,
  registerObserver,
} from '../runtime/runtime.observer.service.js'

export type AttachExecutionBody = {
  delegationToken: string
  nativeSessionId: string
  harnessKey: string
  harnessVersion?: string
  hostIdentity?: string
  credentialTtlSeconds?: number
}

export type ExecutionAttachFacts = {
  organizationId: string
  projectId: string
  runId: string
  executionId: string
  harnessSessionId: string
  harnessKey: string
  harnessVersion: string | null
  hostIdentity: string | null
  credentialExpiresAt: number
  observerId: string
  /** Fresh supervision generation; doubles as the observer credential id. */
  observerIncarnation: string
  capabilityRevision: number
  /** Plaintext observer credential, returned once. Never stored. */
  credential: string
}

/**
 * Bind a worker's native session to its execution (Phase 1 attach).
 * The worker asserts only its delegation token and native session id;
 * every lineage fact in the response is server-derived, never trusted
 * from the caller. Each attach rotates the observer credential, so the
 * returned incarnation retires any orphaned tailer from a dead broker.
 */
export async function attachExecutionNativeSession(
  organizationId: string,
  executionId: string,
  body: AttachExecutionBody
): Promise<ServiceResult<ExecutionAttachFacts>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const tenantId = tenantResolution.data.id

  const verified = await verifyDelegationToken(
    organizationId,
    body.delegationToken
  )
  if (verified.error) return verified
  if (verified.data.executionId !== executionId)
    return {
      data: null,
      error: getError('projects/delegation-token-invalid'),
    }

  const execution = await retrieveExecution(organizationId, executionId)
  if (execution.error) return execution
  if (!['queued', 'running'].includes(execution.data.status))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `Execution ${executionId} is ${execution.data.status}; attach requires a queued or running execution.`,
      }),
    }

  const harnessKey = nativeHarnessKey(body.harnessKey)
  const registered = await registerObserver(organizationId, {
    externalSessionId: body.nativeSessionId,
    harnessKey: body.harnessKey,
    harnessVersion: body.harnessVersion,
    projectId: verified.data.projectId,
    adapterInstanceId: executionId,
    executionId,
  })
  if (registered.error) return registered

  await endSupersededExecutionBinding(
    tenantId,
    executionId,
    body.nativeSessionId
  )

  const current = await retrieveExecution(organizationId, executionId)
  if (current.error) return current
  if (!current.data.harnessSessionId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable'),
    }

  const minted = await mintObserverCredential(
    organizationId,
    registered.data.id,
    body.credentialTtlSeconds !== undefined
      ? { ttlSeconds: body.credentialTtlSeconds }
      : {}
  )
  if (minted.error) return minted

  if (
    !(await bindEvidenceIdentity(
      tenantId,
      executionId,
      body.hostIdentity ?? null,
      body.harnessVersion ?? null
    ))
  )
    return { data: null, error: getError('projects/runtime-binding-invalid') }

  return {
    data: {
      organizationId,
      projectId: verified.data.projectId,
      runId: verified.data.runId,
      executionId,
      harnessSessionId: current.data.harnessSessionId,
      harnessKey,
      harnessVersion: body.harnessVersion ?? null,
      hostIdentity: body.hostIdentity ?? null,
      credentialExpiresAt: minted.data.expiresAt,
      observerId: registered.data.id,
      observerIncarnation: minted.data.id,
      capabilityRevision: RUNTIME_CAPABILITY_REVISION,
      credential: minted.data.token,
    },
    error: null,
  }
}
