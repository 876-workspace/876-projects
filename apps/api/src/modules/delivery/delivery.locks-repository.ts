import type { AcquireOperationLock, OperationLockLease } from '@876/projects/agent-daemon'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export const RELEASE_LOCK_PREFIX = 'release:repo:'

type LockDb = Pick<typeof prisma, '$queryRaw' | '$executeRaw'>

export type LockRow = {
  scope: string; holderExecutionId: string; machineId: string
  fencingToken: bigint; expiresAt: bigint
}

/** Never delete a scope: its fencing counter survives release and expiry. */
export async function acquire(tenantId: string, input: AcquireOperationLock, db: LockDb = prisma) {
  const rows = await db.$queryRaw<LockRow[]>`
    INSERT INTO projects_operation_locks (tenant_id, scope, holder_execution_id, "machineId", fencing_token, acquired_at, expires_at)
    VALUES (${tenantId}, ${input.scope}, ${input.holderExecutionId}, ${input.machineId}, 1, floor(extract(epoch from statement_timestamp()))::bigint,
      floor(extract(epoch from statement_timestamp()))::bigint + ${input.ttlSeconds})
    ON CONFLICT (tenant_id, scope) DO UPDATE SET
      holder_execution_id = EXCLUDED.holder_execution_id,
      "machineId" = EXCLUDED."machineId",
      fencing_token = projects_operation_locks.fencing_token + 1,
      acquired_at = EXCLUDED.acquired_at,
      expires_at = EXCLUDED.expires_at
    WHERE projects_operation_locks.expires_at <= floor(extract(epoch from statement_timestamp()))::bigint
    RETURNING scope, holder_execution_id AS "holderExecutionId", "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
  `
  return rows[0] ?? null
}

export async function renew(tenantId: string, input: OperationLockLease, db: LockDb = prisma) {
  const rows = await db.$queryRaw<LockRow[]>`
    UPDATE projects_operation_locks
    SET expires_at = floor(extract(epoch from statement_timestamp()))::bigint + ${input.ttlSeconds}
    WHERE tenant_id = ${tenantId} AND scope = ${input.scope}
      AND holder_execution_id = ${input.holderExecutionId} AND "machineId" = ${input.machineId}
      AND fencing_token = ${BigInt(input.fencingToken)}
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
    RETURNING scope, holder_execution_id AS "holderExecutionId", "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
  `
  return rows[0] ?? null
}

export async function release(tenantId: string, input: OperationLockLease, db: LockDb = prisma) {
  const changed = await db.$executeRaw`
    UPDATE projects_operation_locks SET expires_at = 0
    WHERE tenant_id = ${tenantId} AND scope = ${input.scope}
      AND holder_execution_id = ${input.holderExecutionId} AND "machineId" = ${input.machineId}
      AND fencing_token = ${BigInt(input.fencingToken)}
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
  `
  return changed > 0
}

export const heldLocks = (tenantId: string) => Prisma.sql`
    SELECT scope, holder_execution_id AS "holderExecutionId", "machineId",
      fencing_token AS "fencingToken", expires_at AS "expiresAt"
    FROM projects_operation_locks WHERE tenant_id = ${tenantId}
      AND starts_with(scope, ${RELEASE_LOCK_PREFIX}) = false
      AND expires_at > floor(extract(epoch from statement_timestamp()))::bigint
    ORDER BY scope LIMIT 200
  `

export async function list(tenantId: string) {
  return prisma.$queryRaw<LockRow[]>(heldLocks(tenantId))
}

/** Lock the lease row for a fenced queue transaction without extending its duration. */
export async function hold(tenantId: string, input: OperationLockLease, db: LockDb) {
  const rows = await db.$queryRaw<{ acquiredAt: bigint }[]>`
    SELECT acquired_at AS "acquiredAt" FROM projects_operation_locks
    WHERE tenant_id = ${tenantId} AND scope = ${input.scope}
      AND holder_execution_id = ${input.holderExecutionId} AND "machineId" = ${input.machineId}
      AND fencing_token = ${BigInt(input.fencingToken)}
      AND expires_at > floor(extract(epoch FROM statement_timestamp()))::bigint
    FOR UPDATE
  `
  return rows[0] ?? null
}
