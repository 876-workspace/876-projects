import { formatEndReason } from '@876/projects/agent-end-reason'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { sessionInclude } from './agent-session.mapper.js'
import {
  isTerminalExecutionStatus,
  TERMINAL_EXECUTION_STATUS_LIST,
  TERMINAL_RUN_STATUSES,
} from '../delivery/delivery.lifecycle.js'
import { expirePendingAccessRequests } from '../delivery/index.js'
import { produceChildLostNotice } from '../delivery/delivery.notice-service.js'
import {
  endClosedRunExecutions,
  endSessionDescendants,
  endOrphanExecutions,
  resumeLostExecution,
} from '../delivery/delivery.execution-sweep.js'
import { touchExecutionActivityIfStale } from '../runtime/runtime.activity.service.js'

// Include launcher-created workers and roots whose session metadata is absent.
// Session-enabled Runs are the boundary; a partial row set can invent roots.
const sessionRun = {
  executions: { some: { sessionTitle: { not: null } } },
} satisfies Prisma.RunWhereInput
const sessionExecution = {
  OR: [
    {
      run: sessionRun,
      OR: [
        { sessionTitle: { not: null } },
        { startedAt: { not: null } },
        { parentExecutionId: { not: null } },
      ],
    },
    { parentExecutionId: { not: null } },
    { children: { some: {} } },
  ],
} satisfies Prisma.ExecutionWhereInput

export const transaction = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => prisma.$transaction(work, { maxWait: 2_000, timeout: 5_000 })

/** Caller holds the Run and execution locks, shared with launcher writes. */
export async function replaceTaskWorkers(
  tx: Prisma.TransactionClient,
  tenantId: string,
  _runId: string,
  parentId: string,
  taskId: string,
  ids: string[],
  timestamp: bigint
) {
  const unique = [...new Set(ids)]
  const workers = await tx.execution.findMany({
    where: {
      tenantId,
      parentExecutionId: parentId,
      id: { in: unique },
      OR: [{ taskId: null }, { taskId }],
    },
    select: { id: true },
  })
  if (workers.length !== unique.length) return false
  await tx.execution.updateMany({
    where: {
      tenantId,
      parentExecutionId: parentId,
      taskId,
      id: { notIn: unique },
    },
    data: { taskId: null, updatedAt: timestamp },
  })
  await tx.execution.updateMany({
    where: { tenantId, parentExecutionId: parentId, id: { in: unique } },
    data: { taskId, updatedAt: timestamp },
  })
  return true
}

export async function diagnoseInvalidTaskWorkers(
  tx: Prisma.TransactionClient,
  tenantId: string,
  parentId: string,
  taskId: string,
  ids: string[]
): Promise<string | null> {
  const unique = [...new Set(ids)]
  if (unique.length === 0 || typeof tx.execution?.findMany !== 'function')
    return null
  const found = await tx.execution.findMany({
    where: { tenantId, id: { in: unique } },
    select: { id: true, parentExecutionId: true, taskId: true },
  })
  const byId = new Map(found.map((row) => [row.id, row]))
  const reasons: string[] = []
  for (const id of unique) {
    const row = byId.get(id)
    if (!row) {
      reasons.push(`${id} was not found in this organization`)
    } else if (row.parentExecutionId !== parentId) {
      reasons.push(`${id} is not a direct child of this session`)
    } else if (row.taskId !== null && row.taskId !== taskId) {
      reasons.push(`${id} is already linked to another task`)
    }
  }
  return reasons.length > 0 ? `${reasons.join('; ')}.` : null
}

export async function listRun(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  const initial = await tx.execution.findMany({
    where: {
      tenantId,
      OR: [{ runId, ...sessionExecution }, { parent: { tenantId, runId } }],
    },
    include: sessionInclude,
  })
  if (initial.length === 0) return initial
  const byId = new Map(initial.map((row) => [row.id, row]))
  let frontier = initial
    .filter((row) => row.runId !== runId)
    .map((row) => row.id)
  for (let depth = 0; depth < 10; depth++) {
    const missingParents = [
      ...new Set(
        [...byId.values()]
          .map((row) => row.parentExecutionId)
          .filter(
            (parentId): parentId is string =>
              parentId !== null && !byId.has(parentId)
          )
      ),
    ]
    if (frontier.length === 0 && missingParents.length === 0) break
    const or: Prisma.ExecutionWhereInput[] = []
    if (frontier.length > 0) or.push({ parentExecutionId: { in: frontier } })
    if (missingParents.length > 0) or.push({ id: { in: missingParents } })
    const next = await tx.execution.findMany({
      where: {
        tenantId,
        id: { notIn: [...byId.keys()] },
        OR: or,
      },
      include: sessionInclude,
    })
    if (next.length === 0) break
    frontier = []
    for (const row of next) {
      if (!byId.has(row.id)) {
        byId.set(row.id, row)
        frontier.push(row.id)
      }
    }
  }
  return [...byId.values()]
}
export const retrieve = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    include: sessionInclude,
  })
/** Most rows one listing loads, so memory never grows with the tenant's history. */
export const SESSION_LIST_LIMIT = 2000

export const listOpenForMetrics = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectIds?: readonly string[],
  createdByUserId?: string
) =>
  tx.execution.findMany({
    where: {
      tenantId,
      status: 'running',
      ...sessionExecution,
      run: {
        ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
        ...(createdByUserId ? { createdByUserId } : {}),
      },
    },
    include: sessionInclude,
  })

/** The newest open execution registered under a harness native session ref. */
export const findOpenByNativeRef = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  nativeRef: string
) =>
  tx.execution.findFirst({
    where: {
      tenantId,
      nativeRef,
      finishedAt: null,
      sessionOutcome: null,
      status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST, 'cancelled'] },
      run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
    },
    orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    include: sessionInclude,
  })

/**
 * Reopens the newest execution of a native ref when it ended only as lost. An
 * older one stays ended, so a ref never regains a session it has moved past.
 */
export async function resumeLostByNativeRef(
  tx: Prisma.TransactionClient,
  tenantId: string,
  nativeRef: string,
  timestamp: bigint
): Promise<boolean> {
  const newest = await tx.execution.findFirst({
    where: { tenantId, nativeRef },
    orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  })
  return newest
    ? resumeLostExecution(tx, tenantId, newest.id, timestamp)
    : false
}

/** Most open sessions one machine's orphan check reads. */
const MACHINE_OPEN_SESSION_LIMIT = 500

/**
 * Open session executions bound to one machine, narrowed to what the daemon's
 * orphan check reads. No tree, reports or usage.
 */
export const listOpenOnMachine = (tenantId: string, machineId: string) =>
  prisma.execution.findMany({
    where: {
      tenantId,
      AND: [sessionExecution],
      finishedAt: null,
      sessionOutcome: null,
      status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST, 'cancelled'] },
      run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
      runtimeBinding: { is: { tenantId, machineId } },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: MACHINE_OPEN_SESSION_LIMIT,
    select: {
      id: true,
      parentExecutionId: true,
      briefId: true,
      nativeRef: true,
      startedAt: true,
      runtimeBinding: {
        select: {
          provider: true,
          authority: true,
          runtimeStatus: true,
          pid: true,
          pidStartTime: true,
          heartbeatAt: true,
          runtimeUpdatedAt: true,
          metadata: true,
        },
      },
    },
  })

/**
 * The session rows a tree is built from: every open session plus those that
 * ended inside the window (`endedSince`), newest first and capped. With no
 * window, the newest SESSION_LIST_LIMIT rows. Never the tenant's whole history.
 */
export const list = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  endedSince?: bigint,
  projectIds?: readonly string[]
) =>
  tx.execution.findMany({
    where: {
      tenantId,
      AND: [
        sessionExecution,
        ...(projectIds
          ? [{ run: { projectId: { in: [...projectIds] } } }]
          : []),
        ...(endedSince === undefined
          ? []
          : [
              {
                OR: [{ finishedAt: null }, { finishedAt: { gte: endedSince } }],
              },
            ]),
      ],
    },
    include: sessionInclude,
    orderBy: [
      ...(endedSince === undefined
        ? []
        : [{ finishedAt: { sort: 'desc' as const, nulls: 'first' as const } }]),
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
    take: SESSION_LIST_LIMIT,
  })
/**
 * Rows by id, for the ancestors of listed sessions that the ended-window cut
 * left out: without them a live worker loses its orchestrator in the tree.
 */
export const byIds = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  ids: readonly string[]
) =>
  ids.length === 0
    ? Promise.resolve([])
    : tx.execution.findMany({
        where: { tenantId, id: { in: [...ids] }, ...sessionExecution },
        include: sessionInclude,
      })

/** Ancestor hops `withAncestors` follows; lineage deeper than this is rare. */
const ANCESTOR_HOPS = 8

/** Adds every missing ancestor of the given rows, a level at a time. */
export async function withAncestors<
  Row extends { id: string; parentExecutionId: string | null },
>(
  rows: Row[],
  load: (ids: string[]) => Promise<Row[]>
): Promise<Row[]> {
  const all = [...rows]
  const known = new Set(all.map((row) => row.id))
  for (let hop = 0; hop < ANCESTOR_HOPS; hop++) {
    const missing = [
      ...new Set(
        all
          .map((row) => row.parentExecutionId)
          .filter((id): id is string => Boolean(id) && !known.has(id!))
      ),
    ]
    if (missing.length === 0) break
    const found = await load(missing)
    for (const id of missing) known.add(id)
    for (const row of found) all.push(row)
    if (found.length === 0) break
  }
  return all
}
export const reports = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
) =>
  tx.executionReport.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      executionId: true,
      kind: true,
      status: true,
      result: true,
      title: true,
      summary: true,
      submittedAt: true,
    },
  })

export async function accessRequests(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[],
  timestamp: bigint
) {
  const rows = await tx.delegationAccessRequest.findMany({
    where: {
      tenantId,
      OR: [
        { executionId: { in: executionIds } },
        { parentExecutionId: { in: executionIds } },
      ],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
    select: {
      id: true,
      executionId: true,
      parentExecutionId: true,
      tokenId: true,
      issueId: true,
      capability: true,
      reason: true,
      status: true,
    },
  })
  const pending = rows.filter((row) => row.status === 'pending')
  const pendingTokenIds = [...new Set(pending.map((row) => row.tokenId))]
  const liveTokenIds =
    pendingTokenIds.length > 0
      ? new Set(
          (
            await tx.delegationToken.findMany({
              where: {
                tenantId,
                id: { in: pendingTokenIds },
                revokedAt: null,
                expiresAt: { gt: timestamp },
              },
              select: { id: true },
            })
          ).map((token) => token.id)
        )
      : new Set<string>()
  const knownExecutionIds = new Set(executionIds)
  const missingPendingExecutionIds = [
    ...new Set(
      pending
        .map((row) => row.executionId)
        .filter((executionId) => !knownExecutionIds.has(executionId))
    ),
  ]
  const missingTerminalExecutionIds = new Set<string>()
  if (missingPendingExecutionIds.length > 0) {
    const found = await tx.execution.findMany({
      where: { tenantId, id: { in: missingPendingExecutionIds } },
      select: {
        id: true,
        status: true,
        finishedAt: true,
        sessionOutcome: true,
      },
    })
    const byId = new Map(found.map((row) => [row.id, row]))
    for (const executionId of missingPendingExecutionIds) {
      const exec = byId.get(executionId)
      if (
        !exec ||
        exec.finishedAt !== null ||
        exec.sessionOutcome !== null ||
        isTerminalExecutionStatus(exec.status)
      ) {
        missingTerminalExecutionIds.add(executionId)
      }
    }
  }
  return rows.map(({ tokenId, ...row }) => ({
    ...row,
    tokenExpired: row.status === 'pending' && !liveTokenIds.has(tokenId),
    executionTerminal:
      row.status === 'pending' &&
      missingTerminalExecutionIds.has(row.executionId),
  }))
}

/**
 * How long a sub-agent of a live parent may stay silent before reconcile ends
 * it. Its stop signal normally ends it first; this catches a lost one.
 */
export const STALLED_CHILD_SECONDS = 3n * 60n * 60n
const STALLED_CHILD_SUMMARY =
  'Auto-ended after three hours without server activity while its parent stayed live.'
const STALLED_CHILD_REASON =
  'Sub-agent sent nothing for three hours while its parent stayed live.'

/** Most auto-ended Executions that get a server-written checkpoint per pass. */
const RECONCILE_CHECKPOINT_LIMIT = 50

export function buildServerRecoveryReport(
  cause: { executionId: string } & (
    | { kind: 'lost' }
    | { kind: 'terminal'; causeText: string }
  )
): {
  title: string
  summary: string
  bodyMarkdown: string
} {
  const isLost = cause.kind === 'lost'
  const title = isLost
    ? 'Recovery report (synthetic): process lost'
    : 'Recovery report (synthetic): worker ended without a report'
  const causeLine = isLost
    ? 'No process heartbeat for 10 minutes; 876 marked the worker lost.'
    : `The worker's process ended (${cause.causeText}) and no report followed.`
  const summary = `${causeLine} No diff is available on the server; no checks observed.`
  const restart = `restart with eight76 restart --execution ${cause.executionId}`
  const bodyMarkdown = [
    "This report was written by 876 because the worker ended without filing one. It records what 876 observed; it is not the worker's account.",
    '',
    '## Exit',
    `- Cause: ${causeLine}`,
    '',
    '## Changes',
    "No diff is available on the server. Inspect the worker's working tree.",
    '',
    '## Checks',
    'No checks were observed by 876.',
    '',
    '## Next action',
    `Inspect the working tree, then accept the changes after your own verification, finish them yourself, or ${restart}.`,
  ].join('\n')
  return { title, summary, bodyMarkdown }
}

/**
 * Returns the ids probed as stale (at most 50); the caller writes
 * their end checkpoints after the transaction commits.
 *
 * Reconciliation runs on the read paths behind the live view (list and
 * retrieve) as well as writes. Fresh observations protect an execution from
 * silence and expired leases. Terminal binding rules apply to confirmed exits.
 * A read-only probe skips the writes when nothing is stale, so
 * steady-state reads take no row locks; the updates keep their predicates so
 * concurrent callers are idempotent and never end fresh activity.
 */
export async function reconcile(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  observed?: ReadonlySet<string>
): Promise<string[]> {
  const observedIds = observed?.size ? { id: { in: [...observed] } } : null
  const unobserved = observedIds ? { NOT: observedIds } : {}
  const open = {
    tenantId,
    run: sessionRun,
    finishedAt: null,
    sessionOutcome: null,
    status: 'running',
  } satisfies Prisma.ExecutionWhereInput
  const cutoff = timestamp - 60n * 60n
  const silentSince = (before: bigint) => ({
    OR: [
      { lastServerActivityAt: { lte: before } },
      { lastServerActivityAt: null, startedAt: { lte: before } },
      {
        lastServerActivityAt: null,
        startedAt: null,
        createdAt: { lte: before },
      },
    ],
  })
  // A sub-agent ends on its own stop signal, not on a short silence: while its
  // parent is open it gets the longer child cutoff below. Once the parent has
  // ended it is stale after the normal hour.
  const stale = {
    ...open,
    ...unobserved,
    runtimeBinding: null,
    AND: [
      {
        OR: [
          { parentExecutionId: null },
          {
            parent: {
              is: {
                OR: [
                  { finishedAt: { not: null } },
                  { sessionOutcome: { not: null } },
                ],
              },
            },
          },
        ],
      },
    ],
    ...silentSince(cutoff),
  } satisfies Prisma.ExecutionWhereInput
  // A sub-agent whose stop signal never arrived (PROJ-218): its parent is
  // still live, but the child has not reported for STALLED_CHILD_SECONDS.
  const staleChildCutoff = timestamp - STALLED_CHILD_SECONDS
  const staleChild = {
    ...open,
    ...unobserved,
    runtimeBinding: null,
    parent: { is: { finishedAt: null, sessionOutcome: null } },
    ...silentSince(staleChildCutoff),
  } satisfies Prisma.ExecutionWhereInput
  // Closing an Issue never ends its workers (PROJ-107): a live Execution
  // stops on its own report, its stop signal or silence, never because the
  // Issue closed, so its delegation token keeps working until it finishes.
  const lostCutoff = timestamp - 600n
  const lostBinding = {
    tenantId,
    ...unobserved,
    finishedAt: null,
    sessionOutcome: null,
    status: { in: ['queued', 'running'] },
    AND: [
      {
        OR: [
          { lastServerActivityAt: null },
          { lastServerActivityAt: { lte: lostCutoff } },
        ],
      },
    ],
    runtimeBinding: {
      is: {
        provider: { not: 'local' },
        runtimeStatus: { in: ['pending', 'starting', 'connected', 'running'] },
        OR: [
          { heartbeatAt: { lte: lostCutoff } },
          {
            heartbeatAt: null,
            pid: { not: null },
            runtimeUpdatedAt: { lte: lostCutoff },
          },
        ],
      },
    },
  } satisfies Prisma.ExecutionWhereInput
  const terminalCutoff = timestamp - 120n
  const terminalBinding = {
    tenantId,
    finishedAt: null,
    sessionOutcome: null,
    status: { in: ['queued', 'running'] },
    ...(observedIds
      ? {
          NOT: {
            AND: [
              observedIds,
              { runtimeBinding: { is: { runtimeStatus: 'lost' } } },
            ],
          },
        }
      : {}),
    runtimeBinding: {
      is: {
        runtimeStatus: {
          in: ['exited', 'startup_failed', 'cancelled', 'lost'],
        },
        runtimeUpdatedAt: { lte: terminalCutoff },
      },
    },
  } satisfies Prisma.ExecutionWhereInput
  const hasBindingQueries = Boolean(tx.executionRuntimeBinding)
  const pending = await tx.execution.findMany({
    where: {
      OR: hasBindingQueries
        ? [stale, lostBinding, terminalBinding, staleChild]
        : [stale, staleChild],
    },
    select: { id: true },
    take: RECONCILE_CHECKPOINT_LIMIT,
  })
  if (pending.length === 0) return []
  const staleEnded = await tx.execution.updateMany({
    where: stale,
    data: {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: 'Auto-ended after one hour without server activity.',
      terminationReason: formatEndReason(
        'auto-ended',
        'No server activity for one hour.'
      ),
    },
  })
  const staleChildEnded = await tx.execution.updateMany({
    where: staleChild,
    data: {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: STALLED_CHILD_SUMMARY,
      terminationReason: formatEndReason('auto-ended', STALLED_CHILD_REASON),
    },
  })
  // Return only Executions that this call actually ended, never racing candidates.
  const reconciledIds = new Set<string>()
  const bindingCandidateIds = new Set<string>()
  if (hasBindingQueries) {
    const lostCandidates = await tx.execution.findMany({
      where: lostBinding,
      include: {
        runtimeBinding: true,
        brief: { select: { key: true } },
        reports: {
          orderBy: [{ sequence: 'desc' }],
          select: {
            id: true,
            status: true,
            result: true,
            kind: true,
            sequence: true,
          },
        },
      },
      take: RECONCILE_CHECKPOINT_LIMIT,
    })
    for (const candidate of lostCandidates) {
      bindingCandidateIds.add(candidate.id)
      const lostReason = formatEndReason(
        'lost',
        'No process heartbeat for 10 minutes.'
      )
      await tx.executionRuntimeBinding.updateMany({
        where: {
          executionId: candidate.id,
          runtimeStatus: {
            in: ['pending', 'starting', 'connected', 'running'],
          },
        },
        data: {
          runtimeStatus: 'lost',
          runtimeUpdatedAt: timestamp,
          terminationReason: lostReason,
        },
      })
      const recovery = buildServerRecoveryReport({
        kind: 'lost',
        executionId: candidate.id,
      })
      const hasFinalOrRecovery = candidate.reports.some(
        (r) => r.status === 'final' || r.kind === 'recovery'
      )
      const lostEnded = await tx.execution.updateMany({
        where: {
          tenantId,
          id: candidate.id,
          finishedAt: null,
          sessionOutcome: null,
        },
        data: {
          status: 'failed',
          sessionOutcome: 'failed',
          finishedAt: timestamp,
          updatedAt: timestamp,
          reportResult: hasFinalOrRecovery ? candidate.reportResult : 'failed',
          reportSummary: candidate.reportSummary ?? recovery.summary,
          terminationReason: lostReason,
        },
      })
      // Only an Execution this call actually ended gets an end continuation note.
      if (lostEnded.count > 0) reconciledIds.add(candidate.id)
      let recoveryReportId =
        candidate.reports.find(
          (r) => r.kind === 'recovery' || r.status === 'final'
        )?.id ?? ''
      if (!hasFinalOrRecovery && tx.executionReport) {
        const sourceRef = `server:recovery:${candidate.id}`
        const nextSequence = (candidate.reports[0]?.sequence ?? 0) + 1
        const newReportId = generateId('executionReport')
        recoveryReportId = newReportId
        await tx.executionReport.upsert({
          where: {
            executionId_sourceRef: {
              executionId: candidate.id,
              sourceRef,
            },
          },
          create: {
            id: newReportId,
            tenantId,
            executionId: candidate.id,
            sequence: nextSequence,
            kind: 'recovery',
            status: 'partial',
            result: 'failed',
            title: recovery.title,
            summary: recovery.summary,
            bodyMarkdown: recovery.bodyMarkdown,
            sourceRef,
            submittedAt: timestamp,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          update: {},
        })
      }
      if (candidate.parentExecutionId) {
        await produceChildLostNotice({
          tenantId,
          execution: candidate,
          recoveryReportId,
          minutes: 10,
          timestamp,
          txClient: tx,
        })
      }
    }
    const terminalCandidates = await tx.execution.findMany({
      where: terminalBinding,
      include: {
        runtimeBinding: true,
        reports: {
          orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }],
          select: {
            id: true,
            status: true,
            result: true,
            kind: true,
            sequence: true,
          },
        },
      },
      take: RECONCILE_CHECKPOINT_LIMIT,
    })
    for (const candidate of terminalCandidates) {
      bindingCandidateIds.add(candidate.id)
      const binding = candidate.runtimeBinding
      if (!binding) continue
      const finalReport = candidate.reports.find((r) => r.status === 'final')
      const hasRecoveryReport = candidate.reports.some(
        (r) => r.kind === 'recovery'
      )
      let nextStatus: 'completed' | 'canceled' | 'failed'
      let nextOutcome: 'completed' | 'handed_off' | 'cancelled' | 'failed'
      if (finalReport) {
        if (finalReport.result === 'failed') {
          nextStatus = 'failed'
          nextOutcome = 'failed'
        } else if (finalReport.result === 'partial') {
          nextStatus = 'completed'
          nextOutcome = 'handed_off'
        } else {
          nextStatus = 'completed'
          nextOutcome = 'completed'
        }
      } else if (binding.runtimeStatus === 'cancelled') {
        nextStatus = 'canceled'
        nextOutcome = 'cancelled'
      } else {
        nextStatus = 'failed'
        nextOutcome = 'failed'
      }
      const causeText =
        binding.runtimeStatus === 'lost'
          ? 'lost'
          : binding.runtimeStatus === 'cancelled'
            ? 'cancelled'
            : binding.runtimeStatus === 'startup_failed'
              ? 'startup failed'
              : binding.exitCode !== null
                ? `exited with code ${binding.exitCode}`
                : 'exited'
      const recovery = buildServerRecoveryReport(
        binding.runtimeStatus === 'lost'
          ? { kind: 'lost', executionId: candidate.id }
          : { kind: 'terminal', causeText, executionId: candidate.id }
      )
      const terminalEnded = await tx.execution.updateMany({
        where: {
          tenantId,
          id: candidate.id,
          finishedAt: null,
          sessionOutcome: null,
        },
        data: {
          status: nextStatus,
          sessionOutcome: nextOutcome,
          finishedAt: timestamp,
          updatedAt: timestamp,
          reportResult:
            finalReport?.result ??
            (!hasRecoveryReport && candidate.reports.length === 0
              ? 'failed'
              : candidate.reportResult),
          reportSummary: candidate.reportSummary ?? recovery.summary,
          terminationReason:
            candidate.terminationReason ??
            binding.terminationReason ??
            formatEndReason(
              binding.runtimeStatus === 'cancelled'
                ? 'canceled'
                : binding.runtimeStatus === 'startup_failed'
                  ? 'startup-timeout'
                  : binding.runtimeStatus === 'lost'
                    ? 'lost'
                    : 'crashed',
              recovery.summary
            ),
        },
      })
      if (terminalEnded.count > 0) reconciledIds.add(candidate.id)
      if (!finalReport && !hasRecoveryReport && tx.executionReport) {
        const sourceRef = `server:recovery:${candidate.id}`
        const maxSequence = candidate.reports.reduce(
          (max, r) => Math.max(max, r.sequence),
          0
        )
        await tx.executionReport.upsert({
          where: {
            executionId_sourceRef: {
              executionId: candidate.id,
              sourceRef,
            },
          },
          create: {
            id: generateId('executionReport'),
            tenantId,
            executionId: candidate.id,
            sequence: maxSequence + 1,
            kind: 'recovery',
            status: 'partial',
            result: 'failed',
            title: recovery.title,
            summary: recovery.summary,
            bodyMarkdown: recovery.bodyMarkdown,
            sourceRef,
            submittedAt: timestamp,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          update: {},
        })
      }
    }
  }
  if (staleEnded.count + staleChildEnded.count > 0) {
    const nonBindingIds = pending
      .map((row) => row.id)
      .filter((id) => !bindingCandidateIds.has(id))
    if (nonBindingIds.length > 0) {
      const actuallyEnded = await tx.execution.findMany({
        where: {
          tenantId,
          id: { in: nonBindingIds },
          finishedAt: timestamp,
          status: 'cancelled',
        },
        select: { id: true },
      })
      for (const row of actuallyEnded) reconciledIds.add(row.id)
    }
  }
  if (reconciledIds.size > 0) {
    await expirePendingAccessRequests(
      tx,
      tenantId,
      [...reconciledIds],
      timestamp
    )
  }
  return [...reconciledIds]
}
/**
 * Ends what nothing can end any other way: executions of a closed Run, and
 * executions with no process and no heartbeat (no daemon owns them, so no
 * cancel or lost rule reaches them). Returns the ids it ended.
 */
export async function reconcileOrphans(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint,
  observed?: ReadonlySet<string>
): Promise<string[]> {
  return [
    ...(await endClosedRunExecutions(tx, tenantId, timestamp)),
    ...(await endOrphanExecutions(tx, tenantId, timestamp, observed)),
  ]
}
export { endClosedRunExecutions, endSessionDescendants }
/**
 * Records that a session called 876: reopens it when it was only lost, keeps
 * its activity clock current and keeps its process record alive.
 */
export async function touch(tenantId: string, id: string) {
  const timestamp = BigInt(Math.floor(Date.now() / 1000))
  await resumeLostExecution(prisma, tenantId, id, timestamp)
  await touchExecutionActivityIfStale(tenantId, id, timestamp)
  const binding = {
    tenantId,
    executionId: id,
    authority: { not: 'projects' },
  } satisfies Prisma.ExecutionRuntimeBindingWhereInput
  await prisma.executionRuntimeBinding.updateMany({
    where: {
      ...binding,
      runtimeStatus: { in: ['starting', 'connected', 'running'] },
      OR: [{ heartbeatAt: null }, { heartbeatAt: { lte: timestamp - 60n } }],
    },
    data: { heartbeatAt: timestamp, runtimeUpdatedAt: timestamp },
  })
  // A process record marked lost is wrong once its open session calls again.
  await prisma.executionRuntimeBinding.updateMany({
    where: {
      ...binding,
      runtimeStatus: 'lost',
      execution: { is: { finishedAt: null, sessionOutcome: null } },
    },
    data: {
      runtimeStatus: 'running',
      heartbeatAt: timestamp,
      runtimeUpdatedAt: timestamp,
      terminationReason: null,
    },
  })
}

export async function findOpenRunByIssue(
  tx: Prisma.TransactionClient,
  tenantId: string,
  issueId: string
): Promise<{ id: string; status: string; startedAt: bigint | null } | null> {
  return (
    (await (
      tx.run as Prisma.TransactionClient['run'] & {
        findFirst?: (args: {
          where: Prisma.RunWhereInput
          orderBy: Prisma.RunOrderByWithRelationInput[]
          select: { id: true; status: true; startedAt: true }
        }) => Promise<{
          id: string
          status: string
          startedAt: bigint | null
        } | null>
      }
    )?.findFirst?.({
      where: {
        tenantId,
        issueId,
        status: { notIn: ['completed', 'canceled', 'failed'] },
      },
      orderBy: [{ number: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, status: true, startedAt: true },
    })) ?? null
  )
}

export async function startLookups(
  tenantId: string,
  input: {
    projectId?: string
    projectKey?: string
    goalId?: string
    issueKey?: string
  }
) {
  let project: { id: string } | null = null
  let preloadedIssue: { id: string; creatorActorId?: string | null } | null =
    null
  if (input.projectId || input.projectKey) {
    project = await prisma.project.findFirst({
      where: {
        tenantId,
        ...(input.projectId
          ? { id: input.projectId }
          : { key: input.projectKey }),
      },
      select: { id: true },
    })
  } else if (input.issueKey) {
    const foundIssue = await prisma.issue.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        OR: [{ identifier: input.issueKey }, { id: input.issueKey }],
      },
      select: { id: true, projectId: true, creatorActorId: true },
    })
    if (foundIssue && foundIssue.projectId) {
      project = { id: foundIssue.projectId }
      preloadedIssue = {
        id: foundIssue.id,
        creatorActorId: foundIssue.creatorActorId,
      }
    }
  }
  if (!project)
    return { project: null, goal: null, issue: null, state: null, type: null }
  const [goal, issue, state, type] = await Promise.all([
    input.goalId
      ? prisma.goal.findFirst({
          where: {
            tenantId,
            projectId: project.id,
            deletedAt: null,
            OR: [{ id: input.goalId }, { key: input.goalId }],
          },
          select: { id: true },
        })
      : null,
    preloadedIssue
      ? preloadedIssue
      : input.issueKey
        ? prisma.issue.findFirst({
            where: {
              tenantId,
              projectId: project.id,
              deletedAt: null,
              OR: [{ identifier: input.issueKey }, { id: input.issueKey }],
            },
            select: { id: true, creatorActorId: true },
          })
        : null,
    prisma.workflowState.findFirst({
      where: { tenantId, archivedAt: null, isDefault: true },
      orderBy: { position: 'asc' },
      select: { id: true, key: true },
    }),
    prisma.workItemType.findFirst({
      where: { tenantId, archivedAt: null, isDefault: true },
      select: { id: true, key: true },
    }),
  ])
  return { project, goal, issue, state, type }
}
