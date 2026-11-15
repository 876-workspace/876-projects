import {
  checkWorkAuthorizationEligibility,
  isActionAuthorized,
} from '@876/projects/contracts'
import {
  currentAuthorization,
  recordAuthorization,
  retrieveSession,
  createOrResumeSession,
  recordAuthorizedWork,
} from '../harness-sessions/index.js'
import {
  retrieveExecution,
  retrieveRun,
  updateExecution,
} from '../delivery/index.js'
import { getError } from '../../http/errors.js'
import type { RegisterObserverBody } from './runtime.schemas.js'
import {
  resolveIngestBinding,
  claimBindingForExecution,
} from './runtime.binding.service.js'
import { nativeHarnessKey } from './runtime.identity.js'
import type { ServiceResult } from '../../http/result.js'

type AuthorizedWork = { sessionId: string; issueId: string; activity: string }

/** Admission binds authorized work before the first native work event. */
export async function authorizeTelemetryWork(
  organizationId: string,
  input: RegisterObserverBody
): Promise<ServiceResult<AuthorizedWork | null>> {
  if (!input.executionId && !input.issueId) return { data: null, error: null }
  let sessionId = input.harnessSessionId
  let issueId = input.issueId
  let parentSessionId: string | null = null
  let bindExecutionSession = false
  if (input.executionId) {
    const execution = await retrieveExecution(organizationId, input.executionId)
    if (execution.error) return { data: null, error: execution.error }
    if (!['queued', 'running'].includes(execution.data.status))
      return {
        data: null,
        error: getError('projects/authorization-context-unavailable'),
      }
    if (execution.data.parentExecutionId) {
      const parent = await retrieveExecution(
        organizationId,
        execution.data.parentExecutionId
      )
      if (parent.error) return { data: null, error: parent.error }
      parentSessionId = parent.data.harnessSessionId
    }
    const run = await retrieveRun(organizationId, execution.data.runId)
    if (run.error) return { data: null, error: run.error }
    issueId = run.data.issueId
    sessionId = execution.data.harnessSessionId ?? sessionId
    if (!sessionId) {
      const session = await createOrResumeSession(organizationId, {
        projectId: run.data.projectId,
        externalSessionId: input.externalSessionId,
        harnessKey: input.harnessKey,
        sourceRef: `runtime:${input.harnessKey}:${input.externalSessionId}`,
      })
      if (session.error) return { data: null, error: session.error }
      sessionId = session.data.session.id
      bindExecutionSession = true
    }
  }
  if (!sessionId || !issueId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable'),
    }
  const session = await retrieveSession(organizationId, sessionId)
  if (session.error) return { data: null, error: session.error }
  if (
    session.data.status !== 'active' ||
    session.data.externalSessionId !== input.externalSessionId ||
    (input.projectId != null && session.data.projectId !== input.projectId) ||
    !session.data.harnessKey ||
    nativeHarnessKey(session.data.harnessKey) !== input.harnessKey
  )
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable'),
    }
  let authorization = await currentAuthorization(
    organizationId,
    sessionId,
    issueId
  )
  if (authorization.error) return { data: null, error: authorization.error }
  if (
    authorization.data.events.length === 0 &&
    parentSessionId &&
    input.executionId
  ) {
    const parent = await currentAuthorization(
      organizationId,
      parentSessionId,
      issueId
    )
    if (parent.error) return { data: null, error: parent.error }
    const evidence = parent.data.events.at(-1)
    if (evidence) {
      authorization = await recordAuthorization(organizationId, sessionId, {
        issueId,
        sourceRef: `delegation:${input.executionId}`,
        source: 'hook',
        authorizedActions: parent.data.permission.authorizedActions.filter(
          (action) =>
            isActionAuthorized(parent.data.permission, action) &&
            !['integrate', 'document'].includes(action)
        ),
        prohibitions: parent.data.permission.prohibitions,
        evidenceQuote: evidence.evidenceQuote,
      })
      if (authorization.error) return { data: null, error: authorization.error }
    }
  }
  const eligibility = checkWorkAuthorizationEligibility(
    authorization.data.permission
  )
  if (!eligibility.eligible || (eligibility.requiresRun && !input.executionId))
    return { data: null, error: getError('projects/authorization-denied') }
  if (bindExecutionSession && input.executionId) {
    const updated = await updateExecution(organizationId, input.executionId, {
      harnessSessionId: sessionId,
    })
    if (updated.error) return { data: null, error: updated.error }
  }
  const activity = isActionAuthorized(authorization.data.permission, 'review')
    ? 'Reviewing'
    : isActionAuthorized(authorization.data.permission, 'investigate')
      ? 'Researching'
      : 'Planning'
  return { data: { sessionId, issueId, activity }, error: null }
}

export async function bindAdmittedObserver(
  organizationId: string,
  tenantId: string,
  observerId: string,
  input: RegisterObserverBody,
  admission: AuthorizedWork | null
) {
  if (!admission) return null
  const identity =
    input.machineId !== undefined || input.harnessVersion !== undefined
      ? {
          ...(input.machineId !== undefined
            ? { machineId: input.machineId }
            : {}),
          ...(input.harnessVersion !== undefined
            ? { harnessVersion: input.harnessVersion }
            : {}),
        }
      : undefined
  const binding = identity
    ? await resolveIngestBinding(
        tenantId,
        observerId,
        input.projectId ?? null,
        input.externalSessionId,
        identity
      )
    : await resolveIngestBinding(
        tenantId,
        observerId,
        input.projectId ?? null,
        input.externalSessionId
      )
  if (!binding) return getError('projects/runtime-binding-invalid')
  if (input.executionId) {
    const claim = await claimBindingForExecution(
      organizationId,
      input.externalSessionId,
      {
        executionId: input.executionId,
        harnessSessionId: input.harnessSessionId,
        ...(input.machineId !== undefined
          ? { machineId: input.machineId }
          : {}),
        ...(input.harnessVersion !== undefined
          ? { harnessVersion: input.harnessVersion }
          : {}),
      }
    )
    if (claim.error) return claim.error
  }
  const recorded = await recordAuthorizedWork(
    organizationId,
    admission.sessionId,
    admission.issueId,
    admission.activity
  )
  return recorded.error
}
