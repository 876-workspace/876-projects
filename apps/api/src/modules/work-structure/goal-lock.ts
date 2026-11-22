import type { Prisma } from '../../db/generated/prisma/client.js'

export type GoalLockTransaction = Pick<Prisma.TransactionClient, '$queryRaw'>

export type GoalLockMode = 'share' | 'update'

export type LockedLiveGoal = {
  id: string
  projectId: string
}

/**
 * Re-reads and locks a live Goal row inside the active transaction so soft
 * deletion (`FOR UPDATE`) and Issue attachment (`FOR SHARE`) serialize cleanly.
 *
 * Callers must always lock the Goal before locking any Issue rows (which are
 * locked in ascending ID order) so concurrent Issue updates and
 * `deleteGoal(..., { clearIssues: true })` never deadlock.
 */
export async function lockLiveGoal(
  transaction: GoalLockTransaction,
  tenantId: string,
  goalId: string,
  options: { projectId?: string | null; mode?: GoalLockMode } = {}
): Promise<LockedLiveGoal | null> {
  if (options.projectId === null) return null
  const mode = options.mode ?? 'share'
  const rows =
    mode === 'update'
      ? await transaction.$queryRaw<LockedLiveGoal[]>`
          SELECT id, project_id AS "projectId"
          FROM projects_goals
          WHERE tenant_id = ${tenantId} AND id = ${goalId} AND deleted_at IS NULL
          FOR UPDATE
        `
      : await transaction.$queryRaw<LockedLiveGoal[]>`
          SELECT id, project_id AS "projectId"
          FROM projects_goals
          WHERE tenant_id = ${tenantId} AND id = ${goalId} AND deleted_at IS NULL
          FOR SHARE
        `
  const row = rows[0] ?? null
  if (!row) return null
  if (options.projectId !== undefined && row.projectId !== options.projectId)
    return null
  return row
}
