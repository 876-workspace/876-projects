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
import { withErrorField, type ServiceResult } from '../../http/result.js'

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
    if (execution.error)
      return {
        data: null,
        error: withErrorField(
          execution.error,
          'executionId',
          `executionId "${input.executionId}" was not found.`
        ),
      }
    if (!['queued', 'running'].includes(execution.data.status))
      return {
        data: null,
        error: getError('projects/authorization-context-unavailable', {
          param: 'executionId',
          message: `executionId "${input.executionId}" has status "${execution.data.status}"; only queued or running executions can register an observer.`,
          description: `Execution ${input.executionId} is in status ${execution.data.status}.`,
        }),
      }
    if (execution.data.parentExecutionId) {
      const parent = await retrieveExecution(
        organizationId,
        execution.data.parentExecutionId
      )
      if (parent.error)
        return {
          data: null,
          error: withErrorField(
            parent.error,
            'executionId',
            `Parent execution "${execution.data.parentExecutionId}" for executionId "${input.executionId}" was not found.`
          ),
        }
      parentSessionId = parent.data.harnessSessionId
    }
    const run = await retrieveRun(organizationId, execution.data.runId)
    if (run.error)
      return {
        data: null,
        error: withErrorField(
          run.error,
          'executionId',
          `Run "${execution.data.runId}" for executionId "${input.executionId}" was not found.`
        ),
      }
    issueId = run.data.issueId
    sessionId = execution.data.harnessSessionId ?? sessionId
    if (!sessionId) {
      const session = await createOrResumeSession(organizationId, {
        projectId: run.data.projectId,
        externalSessionId: input.externalSessionId,
        harnessKey: input.harnessKey,
        sourceRef: `runtime:${input.harnessKey}:${input.externalSessionId}`,
      })
      if (session.error)
        return {
          data: null,
          error: withErrorField(
            session.error,
            session.error.code === 'projects/project-not-found'
              ? input.executionId
                ? 'executionId'
                : 'projectId'
              : 'externalSessionId'
          ),
        }
      sessionId = session.data.session.id
      bindExecutionSession = true
    }
  }
  if (!sessionId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: 'harnessSessionId',
        message:
          'harnessSessionId is required when registering an observer without executionId.',
        description:
          'harnessSessionId is missing and could not be resolved from executionId.',
      }),
    }
  if (!issueId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: 'issueId',
        message:
          'issueId is required when registering an observer without executionId.',
        description:
          'issueId is missing and could not be resolved from executionId.',
      }),
    }
  const sessionParam =
    input.executionId && !input.harnessSessionId
      ? 'executionId'
      : 'harnessSessionId'
  const session = await retrieveSession(organizationId, sessionId)
  if (session.error)
    return {
      data: null,
      error: withErrorField(
        session.error,
        sessionParam,
        `Harness session "${sessionId}" referenced by ${sessionParam} was not found.`
      ),
    }
  if (session.data.status !== 'active')
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: sessionParam,
        message: `${sessionParam} references inactive harness session "${sessionId}" (status: ${session.data.status}).`,
        description: `Harness session ${sessionId} is ${session.data.status}.`,
      }),
    }
  if (session.data.externalSessionId !== input.externalSessionId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: 'externalSessionId',
        message: `externalSessionId "${input.externalSessionId}" does not match harness session "${sessionId}".`,
        description: `Expected externalSessionId ${session.data.externalSessionId ?? 'unset'}.`,
      }),
    }
  if (input.projectId != null && session.data.projectId !== input.projectId)
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: 'projectId',
        message: `projectId "${input.projectId}" does not match harness session "${sessionId}".`,
        description: `Expected projectId ${session.data.projectId ?? 'unset'}.`,
      }),
    }
  if (
    !session.data.harnessKey ||
    nativeHarnessKey(session.data.harnessKey) !==
      nativeHarnessKey(input.harnessKey)
  )
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable', {
        param: 'harnessKey',
        message: `harnessKey "${input.harnessKey}" does not match harness session "${sessionId}".`,
        description: `Expected harnessKey ${session.data.harnessKey ? nativeHarnessKey(session.data.harnessKey) : 'unset'}.`,
      }),
    }
  const authParam = input.executionId ? 'executionId' : 'issueId'
  let authorization = await currentAuthorization(
    organizationId,
    sessionId,
    issueId
  )
  if (authorization.error)
    return { data: null, error: withErrorField(authorization.error, authParam) }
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
    if (parent.error)
      return { data: null, error: withErrorField(parent.error, 'executionId') }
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
      if (authorization.error)
        return {
          data: null,
          error: withErrorField(authorization.error, 'executionId'),
        }
    }
  }
  const eligibility = checkWorkAuthorizationEligibility(
    authorization.data.permission
  )
  if (!eligibility.eligible)
    return {
      data: null,
      error: getError('projects/authorization-denied', {
        param: authParam,
        message: `Current session permission for ${authParam} "${input.executionId ?? issueId}" does not authorize this work mutation.`,
        description: `Session ${sessionId} has no eligible work authorization for ${authParam}.`,
      }),
    }
  if (eligibility.requiresRun && !input.executionId)
    return {
      data: null,
      error: getError('projects/authorization-denied', {
        param: 'executionId',
        message:
          'executionId is required because current session permission requires an active Run.',
        description: 'Authorized work requires an executionId.',
      }),
    }
  if (bindExecutionSession && input.executionId) {
    const updated = await updateExecution(organizationId, input.executionId, {
      harnessSessionId: sessionId,
    })
    if (updated.error)
      return {
        data: null,
        error: withErrorField(updated.error, 'executionId'),
      }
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
  if (!binding)
    return getError('projects/runtime-binding-invalid', {
      param: 'externalSessionId',
      message: `externalSessionId "${input.externalSessionId}" could not resolve a live runtime session binding.`,
      description: 'No live runtime observer binding could be resolved.',
    })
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
    ? withErrorField(
        recorded.error,
        input.executionId ? 'executionId' : 'harnessSessionId'
      )
    : null
}
