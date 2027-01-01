import {
  formatEndReason,
  parseEndReason,
  sanitizeTerminationReason,
} from '@876/projects/agent-end-reason'
import { redactSecretsIn } from '@876/projects/secret-shapes'
import { getError } from '../../http/errors.js'
import { tenantFieldError } from '../../http/result.js'
import { attributeExecutionRuntime } from '../ai-catalog/index.js'
import { reconcileAgentNotifications } from './delivery.agent-notifications.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  produceChildConnectedNotice,
  producePolicyModelDeniedNotice,
  produceChildExitedNotice,
  produceChildReportReadyNotice,
  produceChildUnconfirmedNotice,
  produceScopeViolationNotice,
} from './delivery.notice-service.js'
import type {
  BindDelegationRuntimeBody,
  RestartDelegationRuntimeBody,
  UpdateDelegationRuntimeBody,
} from './delivery.schemas.js'

const STARTUP_FAILED_WITHOUT_REASON = 'The launcher reported no reason.'

function startupFailureReason(input: UpdateDelegationRuntimeBody): string {
  const legacy = parseEndReason(sanitizeTerminationReason(input.terminationReason))
  const reason = input.endReason ?? legacy?.reason ?? 'startup-failed'
  const detail = input.endDetail ?? legacy?.detail ??
    (legacy ? null : input.terminationReason)
  const formatted = formatEndReason(reason, detail)
  return parseEndReason(formatted)?.detail
    ? formatted
    : formatEndReason(reason, STARTUP_FAILED_WITHOUT_REASON)
}

export const VALID_RUNTIME_STATUS_TRANSITIONS: Record<
  string,
  readonly string[]
> = {
  pending: [
    'starting',
    'connected',
    'running',
    'exited',
    'lost',
    'startup_failed',
    'cancelled',
  ],
  starting: [
    'connected',
    'running',
    'exited',
    'lost',
    'startup_failed',
    'cancelled',
  ],
  connected: ['running', 'exited', 'lost', 'startup_failed', 'cancelled'],
  running: ['exited', 'lost', 'startup_failed', 'cancelled'],
  exited: [],
  lost: [],
  startup_failed: [],
  cancelled: [],
}

const TERMINAL_RUNTIME_STATUSES = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
])

export function isTerminalRuntimeStatus(status: string): boolean {
  return TERMINAL_RUNTIME_STATUSES.has(status)
}

export function canTransitionRuntimeStatus(
  from: string,
  to: string
): 'valid' | 'idempotent-terminal' | 'terminal' | 'invalid' {
  if (TERMINAL_RUNTIME_STATUSES.has(from)) {
    return from === to ? 'idempotent-terminal' : 'terminal'
  }
  if (from === to) return 'valid'
  return (VALID_RUNTIME_STATUS_TRANSITIONS[from] ?? []).includes(to)
    ? 'valid'
    : 'invalid'
}

function conflictFieldForBind(
  executionId: string,
  existingBinding: Record<string, unknown> | null | undefined,
  input: BindDelegationRuntimeBody
): { param: string; reason: string } {
  if (!existingBinding) {
    return {
      param: 'executionId',
      reason: `Execution ${executionId} already has a different runtime binding.`,
    }
  }
  if (existingBinding.authority !== input.authority) {
    return {
      param: 'authority',
      reason: `Execution ${executionId} already has runtime binding authority "${String(existingBinding.authority)}", which conflicts with "${input.authority}".`,
    }
  }
  if (existingBinding.provider !== input.provider) {
    return {
      param: 'provider',
      reason: `Execution ${executionId} already has runtime binding provider "${String(existingBinding.provider)}", which conflicts with "${input.provider}".`,
    }
  }
  const optionalFields = [
    'taskRef',
    'threadRef',
    'runRef',
    'nodeRef',
    'harness',
    'model',
    'reasoningEffort',
    'accessMode',
  ] as const
  for (const field of optionalFields) {
    const existingValue = existingBinding[field] ?? null
    const incomingValue = input[field] ?? null
    if (existingValue !== incomingValue) {
      return {
        param: field,
        reason: `Execution ${executionId} already has runtime binding ${field} "${String(existingValue)}", which conflicts with "${String(incomingValue)}".`,
      }
    }
  }
  return {
    param: 'metadata',
    reason: `Execution ${executionId} already has different runtime binding metadata.`,
  }
}

/** Start a new runtime attempt on an existing Execution after loss or interruption. */
export async function restartDelegationRuntime(
  organizationId: string,
  executionId: string,
  input: RestartDelegationRuntimeBody = {}
): Promise<
  ServiceResult<{
    restarted: true
    attemptNumber: number
    previousRuntimeBindingId: string
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution)
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'executionId',
        message: `executionId "${executionId}" was not found.`,
      }),
    }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const result = await repository.restartExecutionRuntime({
    tenantId: tenant.data.id,
    runId: execution.runId,
    executionId,
    reason: redactSecretsIn(input.reason ?? 'restart requested'),
    updatedAt: timestamp,
  })
  if (result.kind === 'not-found')
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'executionId',
        message: `executionId "${executionId}" was not found.`,
      }),
    }
  if (result.kind === 'running')
    return {
      data: null,
      error: getError('projects/execution-already-running', {
        param: 'executionId',
        message: `Execution ${executionId} is already ${result.currentStatus}.`,
        description: 'Refusing to restart an Execution that is already running.',
      }),
    }
  if (result.kind === 'successful')
    return {
      data: null,
      error: getError('projects/execution-already-completed', {
        param: 'executionId',
        message: `Execution ${executionId} is already ${result.executionStatus}.`,
        description: 'Refusing to restart an Execution that finished successfully.',
      }),
    }
  return {
    data: {
      restarted: true,
      attemptNumber: result.attemptNumber,
      previousRuntimeBindingId: result.previousRuntimeBindingId,
    },
    error: null,
  }
}

/** A parent or tenant/daemon credential may bind a child; exact retries are idempotent. */
export async function bindDelegationRuntime(
  organizationId: string,
  executionId: string,
  input: BindDelegationRuntimeBody
): Promise<ServiceResult<{ bound: true }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: tenantFieldError(tenant.error, organizationId) }
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution)
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'executionId',
        message: `executionId "${executionId}" was not found.`,
        description: `Execution ${executionId} was not found.`,
      }),
    }
  if (
    input.parentExecutionId !== undefined &&
    execution.parentExecutionId !== input.parentExecutionId
  )
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'parentExecutionId',
        message: `parentExecutionId "${input.parentExecutionId}" does not match execution "${executionId}".`,
        description: `Execution ${executionId} does not belong to parentExecutionId ${input.parentExecutionId}.`,
      }),
    }
  const result = await repository.bindExecutionRuntime({
    tenantId: tenant.data.id,
    runId: execution.runId,
    executionId,
    ...(input.parentExecutionId !== undefined
      ? { parentExecutionId: input.parentExecutionId }
      : {}),
    binding: {
      provider: input.provider,
      authority: input.authority,
      ...(input.pid !== undefined ? { pid: input.pid } : {}),
      ...(input.pidStartTime !== undefined
        ? { pidStartTime: input.pidStartTime }
        : {}),
      ...(input.machineId !== undefined ? { machineId: input.machineId } : {}),
      taskRef: input.taskRef ?? null,
      threadRef: input.threadRef ?? null,
      runRef: input.runRef ?? null,
      nodeRef: input.nodeRef ?? null,
      harness: input.harness ?? null,
      model: input.model ?? null,
      reasoningEffort: input.reasoningEffort ?? null,
      accessMode: input.accessMode ?? null,
      metadata: redactSecretsIn(input.metadata ?? null) as Parameters<
        typeof repository.bindExecutionRuntime
      >[0]['binding']['metadata'],
    },
  })
  if (result === 'not-found')
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param:
          input.parentExecutionId !== undefined
            ? 'parentExecutionId'
            : 'executionId',
        message:
          input.parentExecutionId !== undefined
            ? `parentExecutionId "${input.parentExecutionId}" did not match execution "${executionId}".`
            : `executionId "${executionId}" was not found.`,
        description:
          input.parentExecutionId !== undefined
            ? `Execution ${executionId} was not found for parentExecutionId ${input.parentExecutionId}.`
            : `Execution ${executionId} was not found.`,
      }),
    }
  let existingContext:
    | Awaited<ReturnType<typeof repository.retrieveExecutionWithContext>>
    | undefined
  if (
    result === 'conflict' &&
    input.authority === 'observed' &&
    input.parentExecutionId === undefined
  ) {
    existingContext = await repository.retrieveExecutionWithContext?.(
      tenant.data.id,
      executionId
    )
    if (existingContext?.runtimeBinding) {
      const replaceLocalPlaceholder =
        existingContext.runtimeBinding.authority === 'observed' &&
        existingContext.runtimeBinding.provider === 'local'
      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const updated = await repository.updateProcessRuntime({
        tenantId: tenant.data.id,
        runId: execution.runId,
        executionId,
        ...(replaceLocalPlaceholder
          ? {
              provider: input.provider,
              authority: input.authority,
              ...(input.harness ? { harness: input.harness } : {}),
              ...(input.threadRef !== undefined
                ? { threadRef: input.threadRef }
                : {}),
              ...(input.runRef !== undefined ? { runRef: input.runRef } : {}),
            }
          : {}),
        ...(input.pid != null ? { pid: input.pid } : {}),
        ...(input.pidStartTime != null
          ? { pidStartTime: input.pidStartTime }
          : {}),
        ...(input.machineId != null ? { machineId: input.machineId } : {}),
        updatedAt: timestamp,
      })
      if (updated.kind !== 'not-found')
        return { data: { bound: true }, error: null }
    }
  }
  if (result === 'conflict') {
    if (existingContext === undefined) {
      existingContext = await repository.retrieveExecutionWithContext?.(
        tenant.data.id,
        executionId
      )
    }
    const conflict = conflictFieldForBind(
      executionId,
      existingContext?.runtimeBinding as
        Record<string, unknown> | null | undefined,
      input
    )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: conflict.param,
        message: `Invalid ${conflict.param}: ${conflict.reason}`,
        description: conflict.reason,
      }),
    }
  }
  return { data: { bound: true }, error: null }
}

/** A heartbeat that carries nothing else to record. */
const isPlainHeartbeat = (input: UpdateDelegationRuntimeBody) =>
  input.heartbeat === true &&
  Object.entries(input).every(
    ([key, value]) =>
      value === undefined || key === 'heartbeat' || key === 'parentExecutionId'
  )

export async function updateDelegationRuntime(
  organizationId: string,
  executionId: string,
  input: UpdateDelegationRuntimeBody,
  options: { delegatedExecutionId?: string } = {}
): Promise<ServiceResult<{ updated: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: tenantFieldError(tenant.error, organizationId) }
  if (options.delegatedExecutionId === executionId) {
    const forbiddenField =
      input.runtimeStatus !== undefined &&
      input.runtimeStatus !== 'connected' &&
      input.runtimeStatus !== 'running'
        ? 'runtimeStatus'
        : input.status !== undefined
          ? 'status'
          : input.authority !== undefined
            ? 'authority'
            : input.exitCode !== undefined
              ? 'exitCode'
              : input.endReason !== undefined
                ? 'endReason'
                : input.terminationReason !== undefined
                  ? 'terminationReason'
                  : null
    if (forbiddenField !== null) {
      return {
        data: null,
        error: getError('projects/forbidden', {
          param: forbiddenField,
          message: `Delegated execution "${executionId}" cannot modify ${forbiddenField}.`,
          description: `Self-updates cannot set ${forbiddenField}.`,
        }),
      }
    }
  }
  // Most updates only say that the process still runs.
  if (
    isPlainHeartbeat(input) &&
    (await repository.recordProcessHeartbeat({
      tenantId: tenant.data.id,
      executionId,
      ...(input.parentExecutionId !== undefined
        ? { parentExecutionId: input.parentExecutionId }
        : {}),
      now: toDbUnixSeconds(nowUnixSeconds()),
    }))
  )
    return { data: { updated: true }, error: null }
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution)
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'executionId',
        message: `executionId "${executionId}" was not found.`,
        description: `Execution ${executionId} was not found.`,
      }),
    }
  if (
    input.parentExecutionId !== undefined &&
    execution.parentExecutionId !== input.parentExecutionId
  )
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'parentExecutionId',
        message: `parentExecutionId "${input.parentExecutionId}" does not match execution "${executionId}".`,
        description: `Execution ${executionId} does not belong to parentExecutionId ${input.parentExecutionId}.`,
      }),
    }
  const selection = input.launchSelection
  if (
    selection &&
    (input.authority === 'external' ||
      (options.delegatedExecutionId !== undefined &&
        (selection.source !== 'run-attach' ||
          options.delegatedExecutionId !== execution.parentExecutionId)))
  ) {
    return {
      data: null,
      error: getError('projects/forbidden', {
        param: 'launchSelection',
        message:
          'Only the authorized launcher may record this process selection.',
      }),
    }
  }
  if (selection) {
    const supportedStatus =
      selection.source === 'run-attach'
        ? input.runtimeStatus === 'running'
        : input.runtimeStatus !== undefined &&
          ['running', 'exited', 'lost'].includes(input.runtimeStatus)
    if (!supportedStatus || !input.pid)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: !supportedStatus ? 'runtimeStatus' : 'pid',
        }),
      }
  }

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  if (
    input.exitedAt !== undefined &&
    (input.runtimeStatus !== 'exited' || input.heartbeat)
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'exitedAt',
        message: 'exitedAt is only valid on a process exit.',
      }),
    }
  if (
    input.status !== undefined &&
    input.runtimeStatus === undefined &&
    input.parentExecutionId !== undefined
  ) {
    const result = await repository.updateExternalRuntime({
      tenantId: tenant.data.id,
      runId: execution.runId,
      executionId,
      parentExecutionId: input.parentExecutionId,
      status: input.status,
      exitCode: input.exitCode ?? null,
      terminationReason: redactSecretsIn(input.terminationReason ?? null),
      updatedAt: timestamp,
    })
    if (result === 'not-found')
      return {
        data: null,
        error: getError('projects/execution-not-found', {
          param: 'parentExecutionId',
          message: `External runtime binding for executionId "${executionId}" under parentExecutionId "${input.parentExecutionId}" was not found.`,
          description: `Execution ${executionId} has no runtime binding under parentExecutionId ${input.parentExecutionId}.`,
        }),
      }
    if (result === 'conflict')
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'status',
          message:
            'Invalid status: Only external runtime bindings accept external status updates.',
          description: 'Only external runtime bindings accept runtime updates.',
        }),
      }
    return { data: { updated: result === 'updated' }, error: null }
  }
  const terminationReason = input.runtimeStatus === 'startup_failed'
    ? startupFailureReason(input)
    : input.endReason
      ? formatEndReason(input.endReason, input.endDetail)
      : input.terminationReason !== undefined
        ? sanitizeTerminationReason(input.terminationReason)
        : undefined
  const recordedLaunch = selection
    ? {
        ...selection,
        attribution: await attributeExecutionRuntime(tenant.data.id, {
          harnessKey: selection.harness,
          rawModelIdentifier: selection.model,
          rawReasoningEffort: selection.effort,
        }),
      }
    : undefined
  const result = await repository.updateProcessRuntime({
    tenantId: tenant.data.id,
    runId: execution.runId,
    executionId,
    ...(input.parentExecutionId !== undefined
      ? { parentExecutionId: input.parentExecutionId }
      : {}),
    ...(input.runtimeStatus !== undefined
      ? { runtimeStatus: input.runtimeStatus }
      : {}),
    ...(input.exitCode !== undefined ? { exitCode: input.exitCode } : {}),
    ...(input.exitedAt !== undefined
      ? { exitedAt: toDbUnixSeconds(input.exitedAt) }
      : {}),
    ...(terminationReason !== undefined ? { terminationReason } : {}),
    ...(input.pid !== undefined ? { pid: input.pid } : {}),
    ...(input.pidStartTime !== undefined
      ? { pidStartTime: input.pidStartTime }
      : {}),
    ...(input.account !== undefined ? { account: input.account } : {}),
    ...(input.accountRef !== undefined ? { accountRef: input.accountRef } : {}),
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(input.machineId !== undefined ? { machineId: input.machineId } : {}),
    ...(input.provider !== undefined ? { provider: input.provider } : {}),
    ...(input.authority !== undefined ? { authority: input.authority } : {}),
    ...(input.harness !== undefined ? { harness: input.harness } : {}),
    ...(input.threadRef !== undefined ? { threadRef: input.threadRef } : {}),
    ...(input.runRef !== undefined ? { runRef: input.runRef } : {}),
    ...(input.heartbeat !== undefined ? { heartbeat: input.heartbeat } : {}),
    ...(input.metadata !== undefined
      ? {
          metadata: redactSecretsIn(input.metadata ?? null) as Parameters<
            typeof repository.updateProcessRuntime
          >[0]['metadata'],
        }
      : {}),
    ...(input.signal !== undefined ? { signal: input.signal } : {}),
    ...(input.scopeViolations !== undefined
      ? { scopeViolations: input.scopeViolations }
      : {}),
    ...(recordedLaunch ? { recordedLaunch } : {}),
    updatedAt: timestamp,
  })
  if (result.kind === 'not-found')
    return {
      data: null,
      error: getError('projects/execution-not-found', {
        param:
          input.parentExecutionId !== undefined
            ? 'parentExecutionId'
            : 'executionId',
        message:
          input.parentExecutionId !== undefined
            ? `parentExecutionId "${input.parentExecutionId}" did not match execution "${executionId}".`
            : `executionId "${executionId}" was not found.`,
        description:
          input.parentExecutionId !== undefined
            ? `Execution ${executionId} was not found for parentExecutionId ${input.parentExecutionId}.`
            : `Execution ${executionId} was not found.`,
      }),
    }
  if (result.kind === 'launch-conflict')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'launchSelection',
        message:
          'This execution already has different or externally owned launch provenance.',
      }),
    }
  if (result.kind === 'terminal')
    return {
      data: null,
      error: getError('projects/runtime-status-terminal', {
        param: 'runtimeStatus',
        params: { executionId, status: result.currentStatus },
      }),
    }
  if (result.kind === 'invalid-transition')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'runtimeStatus',
        message: `Invalid runtimeStatus: Cannot transition runtimeStatus from ${result.currentStatus} to ${input.runtimeStatus}.`,
        description: `Cannot transition runtimeStatus from ${result.currentStatus} to ${input.runtimeStatus}.`,
      }),
    }
  if (result.kind === 'unchanged')
    return { data: { updated: false }, error: null }
  // A late observation is not a new execution end: don't re-run end
  // checkpoints or notify a parent again using the caller's end classification.
  if (result.kind === 'late-exit') {
    // It can still correct the Execution, so the Inbox follows. Retries dedupe.
    await reconcileAgentNotifications(tenant.data.id, execution.runId)
    return { data: { updated: true }, error: null }
  }
  if (execution.parentExecutionId) {
    const execContext =
      (await repository.retrieveExecutionWithContext(
        tenant.data.id,
        executionId
      )) ?? execution

    if (input.runtimeStatus === 'connected') {
      await produceChildConnectedNotice({
        tenantId: tenant.data.id,
        execution: execContext,
        timestamp,
      })
      await producePolicyModelDeniedNotice({
        organizationId,
        tenantId: tenant.data.id,
        execution: execContext,
        timestamp,
      })
    }
    if (
      input.runtimeStatus &&
      ['exited', 'startup_failed', 'cancelled', 'lost'].includes(
        input.runtimeStatus
      )
    ) {
      const latestReport = await repository.retrieveLatestReport(
        tenant.data.id,
        executionId
      )
      await produceChildExitedNotice({
        tenantId: tenant.data.id,
        execution: execContext,
        status: input.runtimeStatus as
          'exited' | 'startup_failed' | 'cancelled' | 'lost',
        ...(input.endClass ? { endClass: input.endClass } : {}),
        endNotice: input.endNotice,
        quotaResetAt: input.quotaResetAt ?? null,
        causeText:
          terminationReason ?? input.endReason ?? input.terminationReason,
        reasonText: input.endDetail ?? input.endReason,
        report: latestReport,
        timestamp,
      })
    }
    if (input.reportReady)
      await produceChildReportReadyNotice({
        tenantId: tenant.data.id,
        execution: { ...execContext, taskId: execContext.taskId ?? null },
        path: input.reportReady.path,
        exited: input.reportReady.exited,
        timestamp,
      })
    if (
      input.metadata &&
      typeof input.metadata === 'object' &&
      !Array.isArray(input.metadata) &&
      (input.metadata as Record<string, unknown>).startupUnconfirmed === true
    ) {
      await produceChildUnconfirmedNotice({
        tenantId: tenant.data.id,
        execution: { ...execContext, taskId: execContext.taskId ?? null },
        timestamp,
      })
    }
    if (input.scopeViolations && input.scopeViolations.length > 0) {
      await produceScopeViolationNotice({
        tenantId: tenant.data.id,
        execution: { ...execContext, taskId: execContext.taskId ?? null },
        scopeViolations: input.scopeViolations,
        timestamp,
      })
    }
  }
  if (
    input.runtimeStatus &&
    ['exited', 'startup_failed', 'cancelled', 'lost'].includes(
      input.runtimeStatus
    )
  ) {
    const { recordEndCheckpointSafely } = await import('../plans/index.js')
    await recordEndCheckpointSafely(tenant.data.id, [executionId])
    const { closeRunsOfEndedSessionsSafely } =
      await import('./delivery.run-auto-close.js')
    await closeRunsOfEndedSessionsSafely(tenant.data.id, [executionId])
    await reconcileAgentNotifications(tenant.data.id, execution.runId)
  }
  return { data: { updated: true }, error: null }
}
