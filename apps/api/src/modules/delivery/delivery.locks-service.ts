import type { AcquireOperationLock, OperationLockLease, OperationLock } from '@876/projects/agent-daemon'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveEnabledTenant } from './delivery.service.js'
import { retrieveExecution } from './delivery.repository.js'
import * as repository from './delivery.locks-repository.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'

export type LockRow = NonNullable<Awaited<ReturnType<typeof repository.acquire>>>

export function serializeOperationLock(row: LockRow): OperationLock {
  return { object: 'operation-lock', scope: row.scope, holderExecutionId: row.holderExecutionId,
    machineId: row.machineId, fencingToken: String(row.fencingToken), expiresAt: Number(row.expiresAt) }
}

export async function changeLock(
  organizationId: string, action: 'acquire' | 'renew' | 'release',
  input: AcquireOperationLock | OperationLockLease, callerExecutionId?: string,
): Promise<ServiceResult<OperationLock | { released: true }>> {
  if (input.scope.startsWith(repository.RELEASE_LOCK_PREFIX))
    return { data: null, error: getError('projects/forbidden') }
  if (callerExecutionId && callerExecutionId !== input.holderExecutionId)
    return { data: null, error: getError('projects/forbidden') }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const execution = await retrieveExecution(tenant.data.id, input.holderExecutionId)
  if (!execution) return { data: null, error: getError('projects/execution-not-found') }
  if (action !== 'release' && isTerminalExecutionStatus(execution.status))
    return { data: null, error: getError('projects/execution-terminal') }
  if (action === 'release') {
    const released = await repository.release(tenant.data.id, input as OperationLockLease)
    return released ? { data: { released: true }, error: null }
      : { data: null, error: getError('projects/operation-lock-lost') }
  }
  const row = action === 'acquire' ? await repository.acquire(tenant.data.id, input)
    : await repository.renew(tenant.data.id, input as OperationLockLease)
  return row ? { data: serializeOperationLock(row), error: null }
    : { data: null, error: getError(action === 'acquire' ? 'projects/operation-lock-held' : 'projects/operation-lock-lost') }
}

export async function listLocks(organizationId: string): Promise<ServiceResult<OperationLock[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  return { data: (await repository.list(tenant.data.id)).map(serializeOperationLock), error: null }
}
