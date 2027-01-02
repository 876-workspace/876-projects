import { formatEndReason } from '@876/projects/agent-end-reason'
import { Prisma } from '../../db/generated/prisma/client.js'
import {
  HANDOFF_RUNTIME_PROVIDER,
  HEARD_RUNTIME_STATUSES,
  heardCutoff,
  TERMINAL_RUN_STATUSES,
} from './delivery.lifecycle.js'
import { skipOpenTodos } from './delivery.open-todos.js'
import { exceptHandoffSessions } from './handoff-runtime.js'

/** Silence after which an execution nothing owns is ended as lost. */
export const ORPHAN_SILENCE_SECONDS = 15n * 60n
/** Most executions one sweep ends, so a read never holds a long transaction. */
export const SWEEP_LIMIT = 200
/** How long a session stays queued with nothing left to start it. */
export const NEVER_STARTED_SECONDS = 24n * 60n * 60n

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
  terminationReason: string,
  runtimeStatus: 'lost' | 'cancelled' = 'lost'
): Promise<string[]> {
  const ended = await tx.execution.updateManyAndReturn({
    where,
    data: {
      status: 'canceled',
      sessionOutcome: 'canceled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: summary,
      terminationReason,
    },
    select: { id: true },
  })
  if (ended.length === 0) return []
  const endingIds = ended.map((row) => row.id)
  await skipOpenTodos(tx, tenantId, endingIds, timestamp)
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
      runtimeStatus,
      runtimeUpdatedAt: timestamp,
      terminationReason,
    },
  })
  // A cloud agent's item cannot go on without its session: give the Brief back.
  await tx.workHandoffItem.updateMany({
    where: {
      tenantId,
      executionId: { in: endingIds },
      status: { in: ['working', 'blocked'] },
    },
    data: { status: 'released', updatedAt: timestamp },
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

const openRun = {
  run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
} satisfies Prisma.ExecutionWhereInput

// Recheck activity under the execution locks before retiring silent sessions.
export async function endSilentRunSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string,
  timestamp: bigint,
  cutoff: bigint
) {
  const candidates = await batch(tx, tenantId, {
    tenantId,
    runId,
    ...open,
    ...openRun,
    AND: [
      exceptHandoffSessions,
      silentSince(cutoff),
      { runtimeBinding: { isNot: liveRuntimeBinding(cutoff) } },
      {
        OR: [
          { lastSessionUpdateAt: null },
          { lastSessionUpdateAt: { lte: cutoff } },
        ],
      },
      {
        OR: [
          { sessionActivityAt: null },
          { sessionActivityAt: { lte: cutoff } },
        ],
      },
    ],
  })
  if (!candidates) return []
  const observed = await liveObservedExecutionIds(tx, tenantId, cutoff)
  return endAll(
    tx,
    tenantId,
    { ...candidates, NOT: { id: { in: [...observed] } } },
    timestamp,
    'No session activity for 24 hours on a Run with closed Issues.',
    formatEndReason('lost', 'No session activity for 24 hours.')
  )
}

/** No server activity since `cutoff`. */
const silentSince = (cutoff: bigint) =>
  ({
    OR: [
      { lastServerActivityAt: { lte: cutoff } },
      { lastServerActivityAt: null, startedAt: { lte: cutoff } },
      {
        lastServerActivityAt: null,
        startedAt: null,
        createdAt: { lte: cutoff },
      },
    ],
  }) satisfies Prisma.ExecutionWhereInput

/**
 * A session whose process is still heard, as `endedWithRun` reads it. Closing
 * its Run does not end it.
 */
const heardProcess = (timestamp: bigint) => {
  const cutoff = heardCutoff(Number(timestamp) * 1000)
  return {
    provider: { not: HANDOFF_RUNTIME_PROVIDER },
    runtimeStatus: { in: [...HEARD_RUNTIME_STATUSES] },
    OR: [
      { heartbeatAt: { gt: cutoff } },
      { heartbeatAt: null, runtimeUpdatedAt: { gt: cutoff } },
    ],
  } satisfies Prisma.ExecutionRuntimeBindingWhereInput
}

/**
 * Whether `endClosedRunExecutions` or `endOrphanExecutions` could find
 * anything to end, in one read. It asks only the conditions that cost nothing
 * more, so a yes may still end nothing, but a no never hides an ending.
 */
export async function mayEndExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint
): Promise<boolean> {
  const cutoff = timestamp - ORPHAN_SILENCE_SECONDS
  const candidate = await tx.execution.findFirst({
    where: {
      tenantId,
      ...open,
      OR: [
        { run: { status: { in: [...TERMINAL_RUN_STATUSES] } } },
        {
          AND: [
            silentSince(cutoff),
            { runtimeBinding: { isNot: liveRuntimeBinding(cutoff) } },
          ],
        },
      ],
    },
    select: { id: true },
  })
  return candidate !== null
}

/**
 * Cancels executions queued for a day that nothing will start: no live
 * launcher, no execution request and no command waiting for a machine.
 */
export async function endNeverStartedExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  observed?: ReadonlySet<string>
): Promise<string[]> {
  const cutoff = timestamp - ORPHAN_SILENCE_SECONDS
  const liveLauncher = {
    finishedAt: null,
    sessionOutcome: null,
    OR: [
      { lastServerActivityAt: { gt: cutoff } },
      { runtimeBinding: { is: liveRuntimeBinding(cutoff) } },
    ],
  } satisfies Prisma.ExecutionWhereInput
  const candidates = await batch(tx, tenantId, {
    tenantId,
    ...open,
    status: 'queued',
    startedAt: null,
    createdAt: { lte: timestamp - NEVER_STARTED_SECONDS },
    ...openRun,
    parent: { isNot: liveLauncher },
    AND: [
      exceptHandoffSessions,
      { runtimeBinding: { isNot: liveRuntimeBinding(cutoff) } },
    ],
  })
  if (!candidates) return []
  const ids = (candidates.id as Prisma.StringFilter).in as string[]
  const [requests, commands] = await Promise.all([
    tx.runDispatchItem.findMany({
      where: {
        tenantId,
        taskId: { in: ids },
        state: { notIn: ['completed', 'failed', 'expired', 'cancelled'] },
      },
      select: { taskId: true },
    }),
    tx.daemonCommand.findMany({
      where: {
        tenantId,
        executionId: { in: ids },
        status: { in: ['pending', 'acknowledged', 'running'] },
        expiresAt: { gt: timestamp },
      },
      select: { executionId: true },
    }),
  ])
  const held = new Set([
    ...(observed ?? (await liveObservedExecutionIds(tx, tenantId, cutoff))),
    ...requests.map((request) => request.taskId),
    ...commands.map((command) => command.executionId),
  ])
  const abandoned = ids.filter((id) => !held.has(id))
  if (!abandoned.length) return []
  return endAll(
    tx,
    tenantId,
    { ...candidates, id: { in: abandoned } },
    timestamp,
    'Never started.',
    formatEndReason('canceled', 'never started'),
    'cancelled'
  )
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
    runtimeBinding: { isNot: heardProcess(timestamp) },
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
      runtimeBinding: { isNot: heardProcess(timestamp) },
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
 * Ends the open sessions of a handoff that closed. Nothing was lost: a person
 * or the server took the work back. No report is written.
 */
export async function endHandoffExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  executionIds: readonly string[],
  detail: string
): Promise<string[]> {
  if (!executionIds.length) return []
  return endAll(
    tx,
    tenantId,
    { tenantId, ...open, id: { in: [...executionIds] } },
    timestamp,
    detail,
    formatEndReason('canceled', detail),
    'cancelled'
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
  const candidates = await batch(tx, tenantId, {
    tenantId,
    ...open,
    ...silentSince(cutoff),
    ...(live.size ? { NOT: { id: { in: [...live] } } } : {}),
    ...openRun,
    children: { none: { ...open, ...openRun } },
    AND: [
      exceptHandoffSessions,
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
