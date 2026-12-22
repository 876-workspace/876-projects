import { formatEndReason } from '@876/projects/agent-end-reason'
import { Prisma } from '../../db/generated/prisma/client.js'
import { TERMINAL_RUN_STATUSES } from './delivery.lifecycle.js'

/** Silence after which an execution nothing owns is ended as lost. */
export const ORPHAN_SILENCE_SECONDS = 15n * 60n
/** Most executions one sweep ends, so a read never holds a long transaction. */
export const SWEEP_LIMIT = 200

const open = {
  finishedAt: null,
  sessionOutcome: null,
  status: { in: ['queued', 'running'] },
} satisfies Prisma.ExecutionWhereInput

const liveRuntimeStatuses = ['pending', 'starting', 'connected', 'running']

export function liveRuntimeBinding(
  cutoff: bigint
): Prisma.ExecutionRuntimeBindingWhereInput {
  return {
    runtimeStatus: { in: liveRuntimeStatuses },
    OR: [
      { heartbeatAt: { gt: cutoff } },
      { heartbeatAt: null, runtimeUpdatedAt: { gt: cutoff } },
    ],
  }
}

export async function liveObservedExecutionIds(
  tx: Prisma.TransactionClient,
  tenantId: string,
  cutoff: bigint
): Promise<Set<string>> {
  const machines = await tx.machine.findMany({
    where: { tenantId, retiredAt: null, lastHeartbeatAt: { gt: cutoff } },
    select: { id: true, observedProcesses: true },
  })
  const ids = new Set<string>()
  const pidsByMachine = new Map<string, Set<number>>()
  for (const machine of machines) {
    const { observedProcesses } = machine
    if (!Array.isArray(observedProcesses)) continue
    for (const process of observedProcesses) {
      if (!process || typeof process !== 'object' || Array.isArray(process))
        continue
      if (typeof process.executionId === 'string' && process.executionId) {
        ids.add(process.executionId)
      }
      if (
        typeof machine.id === 'string' &&
        machine.id &&
        typeof process.pid === 'number' &&
        Number.isInteger(process.pid) &&
        process.pid > 0
      ) {
        let set = pidsByMachine.get(machine.id)
        if (!set) {
          set = new Set<number>()
          pidsByMachine.set(machine.id, set)
        }
        set.add(process.pid)
      }
    }
  }
  if (
    pidsByMachine.size > 0 &&
    typeof tx.executionRuntimeBinding?.findMany === 'function'
  ) {
    const bindings = await tx.executionRuntimeBinding.findMany({
      where: {
        tenantId,
        runtimeStatus: { in: liveRuntimeStatuses },
        OR: [...pidsByMachine.entries()].map(([machineId, pids]) => ({
          machineId,
          pid: { in: [...pids] },
        })),
      },
      select: { executionId: true },
    })
    for (const binding of bindings) {
      if (binding.executionId) ids.add(binding.executionId)
    }
  }
  return ids
}

async function endAll(
  tx: Prisma.TransactionClient,
  tenantId: string,
  where: Prisma.ExecutionWhereInput,
  timestamp: bigint,
  summary: string,
  terminationReason: string
): Promise<string[]> {
  const ended = await tx.execution.updateManyAndReturn({
    where,
    data: {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: summary,
      terminationReason,
    },
    select: { id: true },
  })
  if (ended.length === 0) return []
  const endingIds = ended.map((row) => row.id)
  await tx.delegationAccessRequest.updateMany({
    where: { tenantId, executionId: { in: endingIds }, status: 'pending' },
    data: { status: 'expired', decidedAt: timestamp },
  })
  await tx.executionRuntimeBinding.updateMany({
    where: {
      tenantId,
      executionId: { in: endingIds },
      runtimeStatus: { in: liveRuntimeStatuses },
    },
    data: {
      runtimeStatus: 'lost',
      runtimeUpdatedAt: timestamp,
      terminationReason,
    },
  })
  return endingIds
}

async function batch(
  tx: Prisma.TransactionClient,
  tenantId: string,
  where: Prisma.ExecutionWhereInput
): Promise<Prisma.ExecutionWhereInput | null> {
  const rows = await tx.execution.findMany({
    where,
    select: { id: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: SWEEP_LIMIT,
  })
  if (!rows.length) return null
  // Runtime heartbeats and session writes use these same Execution locks.
  // Read the lease again in the update, after the locks have been acquired.
  const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM projects_executions
    WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(rows.map((row) => row.id))})
    ORDER BY id FOR UPDATE SKIP LOCKED
  `)
  return locked.length
    ? { ...where, id: { in: locked.map((row) => row.id) } }
    : null
}

/**
 * Ends every open execution of a closed Run (or of one Run). A closed Run
 * accepts no status writes, so nothing else can end them. No report is written.
 */
export async function endClosedRunExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  runId?: string
): Promise<string[]> {
  const where: Prisma.ExecutionWhereInput = {
    tenantId,
    ...open,
    ...(runId ? { runId } : {}),
    run: { status: { in: [...TERMINAL_RUN_STATUSES] } },
  }
  const scoped = runId ? where : await batch(tx, tenantId, where)
  if (!scoped) return []
  return endAll(
    tx,
    tenantId,
    scoped,
    timestamp,
    'Auto-ended because its run was closed.',
    formatEndReason('auto-ended', 'The run closed while this was still open.')
  )
}

/**
 * Ends the open sessions of a Run whose pull request merged, so nothing of the
 * delivered work stays on the board. No report is written.
 */
export async function endRunExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  runId: string,
  keepIds: readonly string[] = []
): Promise<string[]> {
  return endAll(
    tx,
    tenantId,
    {
      tenantId,
      runId,
      ...open,
      ...(keepIds.length ? { id: { notIn: [...keepIds] } } : {}),
    },
    timestamp,
    'Auto-ended because its pull request merged and the Run was finalized.',
    formatEndReason(
      'auto-ended',
      'The pull request merged and the Run was finalized.'
    )
  )
}

/**
 * Ends the open descendants of one session, at every depth, and nothing else.
 * Ending a session never ends another live session that shares its Run.
 */
export async function endSessionDescendants(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  sessionId: string
): Promise<string[]> {
  const descendants: string[] = []
  const seen = new Set([sessionId])
  let frontier = [sessionId]
  while (frontier.length) {
    const children = await tx.execution.findMany({
      where: { tenantId, parentExecutionId: { in: frontier } },
      select: { id: true },
    })
    frontier = children.map((child) => child.id).filter((id) => !seen.has(id))
    for (const id of frontier) seen.add(id)
    descendants.push(...frontier)
  }
  if (!descendants.length) return []
  return endAll(
    tx,
    tenantId,
    { tenantId, ...open, id: { in: descendants } },
    timestamp,
    'Auto-ended because its parent session ended.',
    formatEndReason(
      'auto-ended',
      'The parent session ended while this was still open.'
    )
  )
}

/**
 * Reopens a session that ended only because nothing was heard from it, when it
 * calls again. A session ended on purpose, by its parent, with its Run or after
 * a final report stays ended. Returns whether this call reopened it.
 */
export async function resumeLostExecution(
  db: Pick<Prisma.TransactionClient, 'execution' | 'executionRuntimeBinding'>,
  tenantId: string,
  executionId: string,
  timestamp: bigint
): Promise<boolean> {
  const endedAsLost = {
    terminationReason: { startsWith: 'lost' },
  } satisfies Prisma.ExecutionWhereInput
  const resumed = await db.execution.updateMany({
    where: {
      tenantId,
      id: executionId,
      finishedAt: { not: null },
      status: { in: ['cancelled', 'failed'] },
      ...endedAsLost,
      run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
      OR: [
        { parentExecutionId: null },
        { parent: { is: { finishedAt: null, sessionOutcome: null } } },
        { parent: { is: endedAsLost } },
      ],
      reports: { none: { status: 'final' } },
    },
    data: {
      status: 'running',
      sessionOutcome: null,
      finishedAt: null,
      terminationReason: null,
      reportSummary: null,
      reportResult: null,
      lastServerActivityAt: timestamp,
      updatedAt: timestamp,
    },
  })
  if (resumed.count === 0) return false
  await db.executionRuntimeBinding.updateMany({
    where: { tenantId, executionId, runtimeStatus: 'lost' },
    data: {
      runtimeStatus: 'running',
      heartbeatAt: timestamp,
      runtimeUpdatedAt: timestamp,
      terminationReason: null,
    },
  })
  return true
}

/**
 * Ends executions no process owns. A session with no live runtime binding,
 * or an observed (local) binding whose heartbeat stopped, and no server
 * activity for 15 minutes is lost. Daemon-owned bindings keep their own lost
 * rule. An orchestrator with an open child is never orphaned, and no report is
 * fabricated.
 */
export async function endOrphanExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  observed?: ReadonlySet<string>
): Promise<string[]> {
  const cutoff = timestamp - ORPHAN_SILENCE_SECONDS
  const live =
    observed ?? (await liveObservedExecutionIds(tx, tenantId, cutoff))
  const silent = {
    OR: [
      { lastServerActivityAt: { lte: cutoff } },
      { lastServerActivityAt: null, startedAt: { lte: cutoff } },
      {
        lastServerActivityAt: null,
        startedAt: null,
        createdAt: { lte: cutoff },
      },
    ],
  } satisfies Prisma.ExecutionWhereInput
  const candidates = await batch(tx, tenantId, {
    tenantId,
    ...open,
    ...silent,
    ...(live.size ? { NOT: { id: { in: [...live] } } } : {}),
    run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
    children: {
      none: { ...open, run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } } },
    },
    AND: [
      { runtimeBinding: { isNot: liveRuntimeBinding(cutoff) } },
      {
        OR: [
          {
            runtimeBinding: null,
            status: 'running',
            run: { executions: { some: { sessionTitle: { not: null } } } },
          },
          {
            runtimeBinding: {
              is: {
                provider: 'local',
                runtimeStatus: { in: [...liveRuntimeStatuses, 'lost'] },
              },
            },
          },
        ],
      },
    ],
  })
  if (!candidates) return []
  // A machine may have published new observations while we acquired the locks.
  const latestObserved = await liveObservedExecutionIds(tx, tenantId, cutoff)
  return endAll(
    tx,
    tenantId,
    {
      ...candidates,
      ...(latestObserved.size
        ? { NOT: { id: { in: [...latestObserved] } } }
        : {}),
    },
    timestamp,
    'Auto-ended: no process and no heartbeat for 15 minutes.',
    formatEndReason('lost', 'No process and no heartbeat for 15 minutes.')
  )
}
