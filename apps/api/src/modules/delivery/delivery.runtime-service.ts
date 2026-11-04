import { getError } from '../../http/errors.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  BindDelegationRuntimeBody,
  UpdateDelegationRuntimeBody,
} from './delivery.schemas.js'

/** A parent may bind a child once; exact retries are idempotent. */
export async function bindDelegationRuntime(
  organizationId: string,
  executionId: string,
  input: BindDelegationRuntimeBody
): Promise<ServiceResult<{ bound: true }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution || execution.parentExecutionId !== input.parentExecutionId)
    return { data: null, error: getError('projects/execution-not-found') }
  const result = await repository.bindExecutionRuntime({
    tenantId: tenant.data.id,
    runId: execution.runId,
    executionId,
    parentExecutionId: input.parentExecutionId,
    binding: {
      provider: input.provider,
      authority: input.authority,
      taskRef: input.taskRef ?? null,
      threadRef: input.threadRef ?? null,
      runRef: input.runRef ?? null,
      nodeRef: input.nodeRef ?? null,
      harness: input.harness ?? null,
      model: input.model ?? null,
      reasoningEffort: input.reasoningEffort ?? null,
      accessMode: input.accessMode ?? null,
      metadata: (input.metadata ?? null) as Parameters<
        typeof repository.bindExecutionRuntime
      >[0]['binding']['metadata'],
    },
  })
  if (result === 'not-found')
    return { data: null, error: getError('projects/execution-not-found') }
  if (result === 'conflict')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Execution already has a different runtime binding.',
      }),
    }
  return { data: { bound: true }, error: null }
}

export async function updateDelegationRuntime(
  organizationId: string,
  executionId: string,
  input: UpdateDelegationRuntimeBody
): Promise<ServiceResult<{ updated: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution || execution.parentExecutionId !== input.parentExecutionId)
    return { data: null, error: getError('projects/execution-not-found') }
  const result = await repository.updateExternalRuntime({
    tenantId: tenant.data.id,
    runId: execution.runId,
    executionId,
    parentExecutionId: input.parentExecutionId,
    status: input.status,
    exitCode: input.exitCode ?? null,
    terminationReason: input.terminationReason ?? null,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (result === 'not-found')
    return { data: null, error: getError('projects/execution-not-found') }
  if (result === 'conflict')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Only external runtime bindings accept runtime updates.',
      }),
    }
  return { data: { updated: result === 'updated' }, error: null }
}
