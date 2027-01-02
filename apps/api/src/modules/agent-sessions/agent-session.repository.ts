import { formatEndReason } from '@876/projects/agent-end-reason'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { sessionInclude } from './agent-session.mapper.js'
import {
  isTerminalExecutionStatus,
  TERMINAL_EXECUTION_STATUS_LIST,
  HANDOFF_RUNTIME_PROVIDER,
  HEARD_RUNTIME_STATUSES,
  heardCutoff,
  TERMINAL_RUN_STATUSES,
} from '../delivery/delivery.lifecycle.js'
import { expirePendingAccessRequests } from '../delivery/index.js'
import { skipOpenTodos } from '../delivery/delivery.open-todos.js'
import { produceChildLostNotice } from '../delivery/delivery.notice-service.js'
import {
  endClosedRunExecutions,
  endNeverStartedExecutions,
  endSessionDescendants,
  endOrphanExecutions,
} from '../delivery/delivery.execution-sweep.js'
import { exceptHandoffSessions } from '../delivery/handoff-runtime.js'
import { cancelLaunchesOfEndedSessions } from '../execution-requests/execution-request.service.js'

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

/** A session's project, read before a transaction so its grant can be checked. */
export async function projectOfSession(tenantId: string, id: string) {
  const session = await prisma.execution.findFirst({
    where: { tenantId, id },
    select: { run: { select: { projectId: true } } },
  })
  return session?.run.projectId ?? null
}

/** The open session with this harness reference, and its Project. */
export async function placeOfOpenNativeRef(
  tenantId: string,
  nativeRef: string
) {
  const session = await findOpenByNativeRef(prisma, tenantId, nativeRef)
  return session ? { id: session.id, projectId: session.run.projectId } : null
}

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
    where: {
      tenantId,
      parentExecutionId: parentId,
      id: { in: unique },
      // A worker already linked to this task is not written again.
      OR: [{ taskId: null }, { taskId: { not: taskId } }],
    },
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

export const retrieve = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    include: sessionInclude,
  })

/** Which Run and Issue a session is on: what a write to it locks. */
export const placeOf = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    select: { runId: true, run: { select: { issueId: true } } },
  })

/** What an update compares before it writes anything. */
const updatedSelect = {
  parentExecutionId: true,
  finishedAt: true,
  sessionOutcome: true,
  nativeRef: true,
  sessionStage: true,
  sessionTitle: true,
  sessionNote: true,
  sessionActivityText: true,
  sessionActivityKind: true,
  sessionActivitySource: true,
  sessionActivityTitle: true,
  identitySources: true,
  harnessKey: true,
  harnessVersion: true,
  rawModelIdentifier: true,
  rawReasoningEffort: true,
  role: true,
  runtimeBinding: { select: { pid: true } },
  assignedTasks: {
    orderBy: { position: 'asc' },
    select: { title: true, status: true, position: true, issueId: true },
  },
} satisfies Prisma.ExecutionSelect
export type UpdatedSessionRow = Prisma.ExecutionGetPayload<{
  select: typeof updatedSelect
}>
export const retrieveUpdated = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    select: updatedSelect,
  })

/** What starting under a session reads of it, before and after locking it. */
const parentSelect = {
  id: true,
  personUserId: true,
  runId: true,
  briefId: true,
  assignedIssueId: true,
  delegationDepth: true,
  finishedAt: true,
  sessionOutcome: true,
  run: {
    select: {
      projectId: true,
      issueId: true,
      delegationMaxDepth: true,
      createdByUserId: true,
    },
  },
} satisfies Prisma.ExecutionSelect
export type SessionParentRow = Prisma.ExecutionGetPayload<{
  select: typeof parentSelect
}>
export const retrieveParent = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    select: parentSelect,
  })

/** What a repeated start reads of the session it finds. */
const openSessionSelect = {
  id: true,
  personUserId: true,
  tenantId: true,
  runId: true,
  parentExecutionId: true,
  briefId: true,
  role: true,
  sessionStage: true,
  identitySources: true,
  run: {
    select: {
      projectId: true,
      issueId: true,
      issue: { select: { creatorActorId: true } },
    },
  },
  assignedTasks: { select: { id: true }, take: 1 },
} satisfies Prisma.ExecutionSelect
export type OpenSessionRow = Prisma.ExecutionGetPayload<{
  select: typeof openSessionSelect
}>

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
      AND: [exceptHandoffSessions],
      run: {
        ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
        ...(createdByUserId ? { createdByUserId } : {}),
      },
    },
    include: sessionInclude,
  })

/** As `endedWithRun`: in an open Run, or with a process that is still heard. */
const notEndedWithRun = () => {
  const cutoff = heardCutoff(Date.now())
  return {
    OR: [
      { run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } } },
      {
        runtimeBinding: {
          is: {
            provider: { not: HANDOFF_RUNTIME_PROVIDER },
            runtimeStatus: { in: [...HEARD_RUNTIME_STATUSES] },
            OR: [
              { heartbeatAt: { gt: cutoff } },
              { heartbeatAt: null, runtimeUpdatedAt: { gt: cutoff } },
            ],
          },
        },
      },
    ],
  } satisfies Prisma.ExecutionWhereInput
}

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
      status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST] },
      ...notEndedWithRun(),
    },
    orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    select: openSessionSelect,
  })

const machineSessionSelect = {
  id: true,
  parentExecutionId: true,
  briefId: true,
  nativeRef: true,
  startedAt: true,
  finishedAt: true,
  run: { select: { projectId: true } },
  usage: { select: { inputTokens: true, outputTokens: true } },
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
} satisfies Prisma.ExecutionSelect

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
      status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST] },
      ...notEndedWithRun(),
      runtimeBinding: { is: { tenantId, machineId } },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: MACHINE_OPEN_SESSION_LIMIT,
    select: machineSessionSelect,
  })

/**
 * One page of the executions of a machine that ran a native session of their
 * own, newest first. A sub-agent's usage is in its parent's session. With an
 * execution ID: every execution of the same session, whatever its age.
 */
export async function listNativeOnMachine(
  tenantId: string,
  machineId: string,
  query: {
    since?: number
    executionId?: string
    after?: string
    limit: number
  }
) {
  const named = query.executionId
    ? await prisma.execution.findFirst({
        where: { tenantId, id: query.executionId },
        select: { nativeRef: true },
      })
    : null
  if (query.executionId && !named?.nativeRef) return []
  return prisma.execution.findMany({
    where: {
      tenantId,
      runtimeBinding: { is: { tenantId, machineId } },
      nativeRef: named?.nativeRef ?? { not: null },
      NOT: { nativeRef: { contains: '#' } },
      ...(query.since !== undefined && !named
        ? {
            OR: [
              { finishedAt: null },
              { finishedAt: { gte: BigInt(query.since) } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit,
    ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
    select: machineSessionSelect,
  })
}

/** The last MCP call of each session, for its liveness. */
export async function lastMcpActivity(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
): Promise<ReadonlyMap<string, bigint | null>> {
  const rows = await tx.executionRuntimeProjection.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    select: { executionId: true, lastMcpActivityAt: true },
  })
  return new Map(rows.map((row) => [row.executionId, row.lastMcpActivityAt]))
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
    | { kind: 'unreported' }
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
  const causeLine =
    cause.kind === 'lost'
      ? 'No process heartbeat for 10 minutes; 876 marked the worker lost.'
      : cause.kind === 'unreported'
        ? 'exited with code 0 without a report. Review the working tree.'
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

/** Ids of the tenants with an unfinished execution, at most `limit`. */
export async function listOpenTenantIds(limit: number): Promise<string[]> {
  // groupBy, not `distinct`: Prisma applies `distinct` after it has loaded
  // every open execution.
  const rows = await prisma.execution.groupBy({
    by: ['tenantId'],
    where: { finishedAt: null },
    orderBy: { tenantId: 'asc' },
    take: limit,
  })
  return rows.map((row) => row.tenantId)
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
      exceptHandoffSessions,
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
    AND: [exceptHandoffSessions],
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
      exceptHandoffSessions,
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
  // A binding that never had a heartbeat or a process id gives the lost rule
  // nothing to time, so its session ends on the stale time instead. A
  // `pending` one is a launch that still waits, which is not lost.
  const unheardBinding = {
    ...lostBinding,
    AND: [exceptHandoffSessions, silentSince(cutoff)],
    runtimeBinding: {
      is: {
        provider: { not: 'local' },
        runtimeStatus: { in: ['starting', 'connected', 'running'] },
        heartbeatAt: null,
        pid: null,
        runtimeUpdatedAt: { lte: cutoff },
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
    AND: [exceptHandoffSessions],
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
  // Launches left open under sessions that ended on a path that names no ids.
  const canceledIds = await cancelLaunchesOfEndedSessions(
    tx,
    tenantId,
    timestamp,
    undefined,
    RECONCILE_CHECKPOINT_LIMIT
  )
  const pending = await tx.execution.findMany({
    where: {
      OR: hasBindingQueries
        ? [stale, lostBinding, terminalBinding, staleChild, unheardBinding]
        : [stale, staleChild],
    },
    select: { id: true },
    take: RECONCILE_CHECKPOINT_LIMIT,
  })
  if (pending.length === 0) return canceledIds
  const staleEnded = await tx.execution.updateMany({
    where: stale,
    data: {
      status: 'canceled',
      sessionOutcome: 'canceled',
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
      status: 'canceled',
      sessionOutcome: 'canceled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: STALLED_CHILD_SUMMARY,
      terminationReason: formatEndReason('auto-ended', STALLED_CHILD_REASON),
    },
  })
  // Return only Executions that this call actually ended, never racing candidates.
  const reconciledIds = new Set<string>(canceledIds)
  const bindingCandidateIds = new Set<string>()
  if (hasBindingQueries) {
    const lostCandidates = await tx.execution.findMany({
      where: { OR: [lostBinding, unheardBinding] },
      include: {
        runtimeBinding: true,
        brief: { select: { key: true } },
        assignedIssue: { select: { identifier: true, creatorActorId: true } },
        run: {
          select: {
            issue: { select: { identifier: true, creatorActorId: true } },
          },
        },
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
      // A synthetic report is not the worker's account of its work.
      const finalReport = candidate.reports.find(
        (r) => r.status === 'final' && r.kind !== 'recovery'
      )
      const cleanExit =
        !finalReport &&
        binding.runtimeStatus === 'exited' &&
        binding.exitCode === 0
      const workerReported = candidate.reports.some(
        (r) => r.kind !== 'recovery'
      )
      const hasRecoveryReport = candidate.reports.some(
        (r) => r.kind === 'recovery'
      )
      let nextStatus: 'completed' | 'canceled' | 'failed'
      let nextOutcome: 'completed' | 'handed_off' | 'canceled' | 'failed'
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
        nextOutcome = 'canceled'
      } else if (cleanExit) {
        // The result is not known, so a person or the parent must review it.
        nextStatus = 'completed'
        nextOutcome = 'handed_off'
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
          : cleanExit
            ? { kind: 'unreported', executionId: candidate.id }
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
            (cleanExit
              ? 'partial'
              : !hasRecoveryReport && candidate.reports.length === 0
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
                    : cleanExit
                      ? 'exited-without-report'
                      : 'crashed',
              recovery.summary
            ),
        },
      })
      if (terminalEnded.count > 0) reconciledIds.add(candidate.id)
      if (
        !finalReport &&
        !hasRecoveryReport &&
        !(cleanExit && workerReported) &&
        tx.executionReport
      ) {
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
            result: cleanExit ? 'partial' : 'failed',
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
          status: 'canceled',
        },
        select: { id: true },
      })
      for (const row of actuallyEnded) reconciledIds.add(row.id)
    }
  }
  if (reconciledIds.size > 0) {
    await skipOpenTodos(tx, tenantId, [...reconciledIds], timestamp)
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
    ...(await endNeverStartedExecutions(tx, tenantId, timestamp, observed)),
  ]
}
export { endClosedRunExecutions, endSessionDescendants }
export async function touch(tenantId: string, id: string) {
  const timestamp = BigInt(Math.floor(Date.now() / 1000))
  await prisma.execution.updateMany({
    where: {
      tenantId,
      id,
      run: sessionRun,
      finishedAt: null,
      status: 'running',
      OR: [
        { lastServerActivityAt: null },
        { lastServerActivityAt: { lte: timestamp - 15n } },
      ],
    },
    data: { lastServerActivityAt: timestamp },
  })
  if (prisma.executionRuntimeBinding?.updateMany) {
    await prisma.executionRuntimeBinding.updateMany({
      where: {
        tenantId,
        executionId: id,
        authority: { not: 'projects' },
        runtimeStatus: { in: ['starting', 'connected', 'running'] },
        OR: [{ heartbeatAt: null }, { heartbeatAt: { lte: timestamp - 15n } }],
      },
      data: { heartbeatAt: timestamp, runtimeUpdatedAt: timestamp },
    })
  }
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

const ownershipSelect = {
  id: true,
  personUserId: true,
  runtimeBinding: {
    select: {
      account: true,
      machine: { select: { id: true, ownerUserId: true, visibility: true } },
    },
  },
  issueClaims: {
    select: { ownerUserId: true, ownerName: true, accountLabel: true },
    orderBy: { createdAt: 'desc' },
  },
} satisfies Prisma.ExecutionSelect

/**
 * The stored facts that say whose each Execution is, and the account it runs
 * on. A session row has no owner of its own.
 */
export function listOwnershipFacts(
  tenantId: string,
  ids: readonly string[],
  /** A transaction, to read what it has written. */
  db: Pick<Prisma.TransactionClient, 'execution'> = prisma
) {
  return db.execution.findMany({
    where: { tenantId, id: { in: [...ids] } },
    select: ownershipSelect,
  })
}

const sessionLineSelect = {
  ...ownershipSelect,
  parentExecutionId: true,
  launchedByExecutionId: true,
  runId: true,
  assignedIssueId: true,
  run: { select: { projectId: true, issueId: true } },
} satisfies Prisma.ExecutionSelect

/** A session and its ancestors with their ownership facts, the session first. */
export async function sessionLine(
  tenantId: string,
  id: string,
  db: Pick<Prisma.TransactionClient, 'execution'> = prisma
) {
  const read = (sessionId: string) =>
    db.execution.findFirst({
      where: { tenantId, id: sessionId },
      select: sessionLineSelect,
    })
  const line: NonNullable<Awaited<ReturnType<typeof read>>>[] = []
  let next: string | null = id
  while (next && !line.some((session) => session.id === next)) {
    const session = await read(next)
    if (!session) break
    line.push(session)
    next = session.parentExecutionId
  }
  return line
}

/** Holds a session, wherever its Run is, until the transaction ends. */
export async function lockSession(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) {
  await tx.$queryRaw`SELECT id FROM projects_executions WHERE tenant_id = ${tenantId} AND id = ${id} FOR UPDATE`
}

/** The machines a start or a continue of one of these sessions was sent to. */
export async function machinesSentTo(
  tenantId: string,
  executionIds: readonly string[]
) {
  const commands = await prisma.daemonCommand.findMany({
    where: {
      tenantId,
      executionId: { in: [...executionIds] },
      kind: { in: ['delegate_start', 'resume'] },
    },
    select: { machineId: true },
  })
  if (!commands.length) return []
  return prisma.machine.findMany({
    where: { tenantId, id: { in: commands.map((item) => item.machineId) } },
    select: { id: true, ownerUserId: true },
  })
}

/** The machines that run the workers of a session on this Brief. */
export async function machinesOfWorkers(
  tenantId: string,
  parentExecutionId: string,
  briefId: string
) {
  const workers = await prisma.execution.findMany({
    where: { tenantId, parentExecutionId, briefId },
    select: {
      id: true,
      runtimeBinding: {
        select: { machine: { select: { id: true, ownerUserId: true } } },
      },
    },
  })
  if (!workers.length) return []
  return [
    ...workers.flatMap(({ runtimeBinding }) => runtimeBinding?.machine ?? []),
    ...(await machinesSentTo(
      tenantId,
      workers.map((worker) => worker.id)
    )),
  ]
}

/** The assigned Issues, among these sessions, of another Project than their Run's. */
export async function assignedIssuesElsewhere(
  tenantId: string,
  ids: readonly string[]
) {
  const sessions = await prisma.execution.findMany({
    where: { tenantId, id: { in: [...ids] }, assignedIssueId: { not: null } },
    select: {
      id: true,
      run: { select: { projectId: true } },
      assignedIssue: {
        select: { projectId: true, creatorActorId: true, title: true },
      },
    },
  })
  return sessions.flatMap(({ id, run, assignedIssue }) =>
    assignedIssue && assignedIssue.projectId !== run.projectId
      ? [{ sessionId: id, issue: assignedIssue }]
      : []
  )
}
