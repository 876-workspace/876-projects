import type { AcquireOperationLock, OperationLockLease } from '@876/projects/agent-daemon'
import { prisma } from '../../db/index.js'

type LockRow = {
  scope: string; holderExecutionId: string; machineId: string
  fencingToken: bigint; expiresAt: bigint
}

/** Never delete a scope: its fencing counter survives release and expiry. */
export async function acquire(tenantId: string, input: AcquireOperationLock) {
  const rows = await prisma.$queryRaw<LockRow[]>`
    INSERT INTO projects_operation_locks (tenant_id, scope, holder_execution_id, machine_id, fencing_token, expires_at)
    VALUES (${tenantId}, ${input.scope}, ${input.holderExecutionId}, ${input.machineId}, 1,
      floor(extract(epoch from statement_timestamp()))::bigint + ${input.ttlSeconds})
    ON CONFLICT (tenant_id, scope) DO UPDATE SET
      holder_execution_id = EXCLUDED.holder_execution_id,
      machine_id = EXCLUDED.machine_id,
      fencing_token = projects_operation_locks.fencing_token + 1,
      expires_at = EXCLUDED.expires_at
    WHERE projects_operation_locks.expires_at <= floor(extract(epoch from statement_timestamp()))::bigint
    RETURNING scope, holder_execution_id AS "holderExecutionId", machine_id AS "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
  `
  return rows[0] ?? null
}

export async function renew(tenantId: string, input: OperationLockLease) {
  const rows = await prisma.$queryRaw<LockRow[]>`
    UPDATE projects_operation_locks
    SET expires_at = floor(extract(epoch from statement_timestamp()))::bigint + ${input.ttlSeconds}
    WHERE tenant_id = ${tenantId} AND scope = ${input.scope}
      AND holder_execution_id = ${input.holderExecutionId} AND machine_id = ${input.machineId}
      AND fencing_token = ${BigInt(input.fencingToken)}
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
    RETURNING scope, holder_execution_id AS "holderExecutionId", machine_id AS "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
  `
  return rows[0] ?? null
}

export async function release(tenantId: string, input: OperationLockLease) {
  const changed = await prisma.$executeRaw`
    UPDATE projects_operation_locks SET expires_at = 0
    WHERE tenant_id = ${tenantId} AND scope = ${input.scope}
      AND holder_execution_id = ${input.holderExecutionId} AND machine_id = ${input.machineId}
      AND fencing_token = ${BigInt(input.fencingToken)}
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
  `
  return changed > 0
}

export async function list(tenantId: string) {
  return prisma.$queryRaw<LockRow[]>`
    SELECT scope, holder_execution_id AS "holderExecutionId", machine_id AS "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
    FROM projects_operation_locks WHERE tenant_id = ${tenantId}
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
    ORDER BY scope LIMIT 200
  `
}
