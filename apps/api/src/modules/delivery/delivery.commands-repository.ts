import type {
  CancelCommandPayload,
  DaemonCommandResult,
  DelegateStartPayload,
  HeavyJobPayload,
} from '@876/projects/contracts'
import { redactSecretsIn } from '@876/projects/secret-shapes'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

const TERMINAL_STATUSES = new Set([
  'succeeded',
  'failed',
  'busy',
  'cancelled',
  'expired',
])

export function findRepositoryById(tenantId: string, repositoryId: string) {
  return prisma.repository.findFirst({
    where: { tenantId, id: repositoryId },
    select: { id: true, url: true },
  })
}

export function findRepositoryByUrl(tenantId: string, url: string) {
  return prisma.repository.findFirst({
    where: { tenantId, url },
    select: { id: true, url: true },
  })
}

export function findExecutionById(tenantId: string, executionId: string) {
  return prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: { id: true, runId: true },
  })
}

export function createDaemonCommand(input: {
  id: string
  tenantId: string
  machineId: string
  machineLabel: string | null
  kind: 'heavy_job' | 'resume' | 'delegate_start' | 'cancel'
  requestedByExecutionId: string | null
  executionId: string | null
  runId: string | null
  payload:
    | HeavyJobPayload
    | DelegateStartPayload
    | CancelCommandPayload
    | Record<string, unknown>
  now: bigint
  expiresAt: bigint
}) {
  return prisma.daemonCommand.create({
    data: {
      id: input.id,
      tenantId: input.tenantId,
      machineId: input.machineId,
      machineLabel: input.machineLabel,
      kind: input.kind,
      status: 'pending',
      executionId: input.executionId,
      runId: input.runId,
      requestedByExecutionId: input.requestedByExecutionId,
      payload: input.payload as Prisma.InputJsonValue,
      createdAt: input.now,
      expiresAt: input.expiresAt,
      updatedAt: input.now,
    },
  })
}

export function retrieveDaemonCommand(tenantId: string, commandId: string) {
  return prisma.daemonCommand.findFirst({
    where: { tenantId, id: commandId },
  })
}

export function listPendingMachineCommands(
  tenantId: string,
  machineId: string,
  now: bigint
) {
  return prisma.daemonCommand.findMany({
    where: {
      tenantId,
      machineId,
      status: 'pending',
      expiresAt: { gt: now },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 100,
  })
}

export type TransitionCommandResult<T> =
  | { status: 'ok'; row: T }
  | { status: 'not-found' }
  | { status: 'forbidden' }
  | { status: 'terminal' }
  | { status: 'conflict' }

export async function acknowledgeDaemonCommand(input: {
  tenantId: string
  commandId: string
  expectedMachineId?: string
  remoteContinueEnabled: boolean
  now: bigint
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.daemonCommand.findFirst({
      where: { tenantId: input.tenantId, id: input.commandId },
    })
    if (!existing) return { status: 'not-found' } as const
    if (
      input.expectedMachineId &&
      existing.machineId !== input.expectedMachineId
    )
      return { status: 'forbidden' } as const
    if (existing.kind === 'resume' && !input.remoteContinueEnabled)
      return { status: 'forbidden' } as const
    if (existing.status === 'acknowledged')
      return { status: 'ok', row: existing } as const
    if (TERMINAL_STATUSES.has(existing.status))
      return { status: 'terminal' } as const
    if (existing.status === 'pending' && existing.expiresAt <= input.now) {
      await tx.daemonCommand.updateMany({
        where: { tenantId: input.tenantId, id: input.commandId, status: 'pending' },
        data: { status: 'expired', finishedAt: input.now, updatedAt: input.now },
      })
      return { status: 'terminal' } as const
    }
    if (existing.status !== 'pending') return { status: 'conflict' } as const
    const updated = await tx.daemonCommand.updateMany({
      where: { tenantId: input.tenantId, id: input.commandId, status: 'pending' },
      data: {
        status: 'acknowledged',
        acknowledgedAt: input.now,
        updatedAt: input.now,
      },
    })
    if (updated.count === 0) return { status: 'conflict' } as const
    const row = await tx.daemonCommand.findFirst({
      where: { tenantId: input.tenantId, id: input.commandId },
    })
    return row ? ({ status: 'ok', row } as const) : ({ status: 'not-found' } as const)
  })
}

export async function recordDaemonCommandResult(input: {
  tenantId: string
  commandId: string
  expectedMachineId?: string
  status: 'running' | 'succeeded' | 'failed' | 'busy' | 'cancelled'
  result: DaemonCommandResult | null
  now: bigint
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.daemonCommand.findFirst({
      where: { tenantId: input.tenantId, id: input.commandId },
    })
    if (!existing) return { status: 'not-found' } as const
    if (
      input.expectedMachineId &&
      existing.machineId !== input.expectedMachineId
    )
      return { status: 'forbidden' } as const
    if (TERMINAL_STATUSES.has(existing.status))
      return { status: 'terminal' } as const

    if (input.status === 'running') {
      if (existing.status === 'running')
        return { status: 'ok', row: existing } as const
      if (existing.status !== 'pending' && existing.status !== 'acknowledged')
        return { status: 'conflict' } as const
      const updated = await tx.daemonCommand.updateMany({
        where: {
          tenantId: input.tenantId,
          id: input.commandId,
          status: { in: ['pending', 'acknowledged'] },
        },
        data: {
          status: 'running',
          acknowledgedAt: existing.acknowledgedAt ?? input.now,
          startedAt: existing.startedAt ?? input.now,
          updatedAt: input.now,
        },
      })
      if (updated.count === 0) return { status: 'conflict' } as const
      const row = await tx.daemonCommand.findFirst({
        where: { tenantId: input.tenantId, id: input.commandId },
      })
      return row ? ({ status: 'ok', row } as const) : ({ status: 'not-found' } as const)
    }

    const updated = await tx.daemonCommand.updateMany({
      where: {
        tenantId: input.tenantId,
        id: input.commandId,
        status: { in: ['pending', 'acknowledged', 'running'] },
      },
      data: {
        status: input.status,
        acknowledgedAt: existing.acknowledgedAt ?? input.now,
        startedAt:
          existing.startedAt ?? (input.status === 'busy' ? null : input.now),
        finishedAt: input.now,
        updatedAt: input.now,
        ...(input.result !== null
          ? { result: input.result as Prisma.InputJsonValue }
          : {}),
      },
    })
    if (updated.count === 0) return { status: 'conflict' } as const
    const row = await tx.daemonCommand.findFirst({
      where: { tenantId: input.tenantId, id: input.commandId },
    })
    return row ? ({ status: 'ok', row } as const) : ({ status: 'not-found' } as const)
  })
}

const ENDED_EXECUTION_STATUSES = new Set([
  'completed',
  'failed',
  'canceled',
  'cancelled',
])
const TERMINAL_BINDING_STATUSES = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
  'canceled',
  'completed',
  'failed',
])
const LIVE_BINDING_STATUSES = new Set([
  'starting',
  'running',
  'connected',
  'recovering',
])

export async function cancelExecutionWithCommands(input: {
  tenantId: string
  executionId: string
  reason: string
  requestedByExecutionId: string | null
  cancelCommandId: string
  now: bigint
  expiresAt: bigint
}) {
  return prisma.$transaction(async (tx) => {
    const execution = await tx.execution.findFirst({
      where: { tenantId: input.tenantId, id: input.executionId },
      select: {
        id: true,
        runId: true,
        status: true,
        finishedAt: true,
        sessionOutcome: true,
      },
    })
    if (!execution) return { status: 'not-found' as const }

    const pendingCommands = await tx.daemonCommand.findMany({
      where: {
        tenantId: input.tenantId,
        executionId: input.executionId,
        kind: { in: ['delegate_start', 'resume'] },
        status: { in: ['pending', 'acknowledged'] },
      },
      select: { id: true, machineId: true },
    })
    let cancelledCommands = 0
    if (pendingCommands.length > 0) {
      const updated = await tx.daemonCommand.updateMany({
        where: {
          tenantId: input.tenantId,
          id: { in: pendingCommands.map((cmd) => cmd.id) },
          status: { in: ['pending', 'acknowledged'] },
        },
        data: {
          status: 'cancelled',
          finishedAt: input.now,
          updatedAt: input.now,
        },
      })
      cancelledCommands = updated.count
    }

    if (
      execution.finishedAt !== null ||
      execution.sessionOutcome !== null ||
      ENDED_EXECUTION_STATUSES.has(execution.status)
    ) {
      return {
        status: 'already-ended' as const,
        executionId: execution.id,
        executionStatus: execution.status,
        cancelledCommands,
      }
    }

    const binding = await tx.executionRuntimeBinding.findFirst({
      where: { tenantId: input.tenantId, executionId: input.executionId },
      select: {
        machineId: true,
        runtimeStatus: true,
        pid: true,
      },
    })
    const activeCommand = await tx.daemonCommand.findFirst({
      where: {
        tenantId: input.tenantId,
        executionId: input.executionId,
        kind: 'delegate_start',
        status: { in: ['running', 'succeeded'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { machineId: true, machineLabel: true },
    })

    await tx.execution.update({
      where: { id: execution.id },
      data: {
        status: 'canceled',
        finishedAt: input.now,
        sessionOutcome: 'cancelled',
        terminationReason: 'canceled',
        reportSummary: redactSecretsIn(input.reason),
        updatedAt: input.now,
      },
    })

    if (typeof tx.runTask?.updateMany === 'function') {
      await tx.runTask.updateMany({
        where: {
          tenantId: input.tenantId,
          assignedExecutionId: execution.id,
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: {
          status: 'skipped',
          updatedAt: input.now,
          revision: { increment: 1 },
        },
      })
    }
    if (typeof tx.runTaskAttempt?.updateMany === 'function') {
      await tx.runTaskAttempt.updateMany({
        where: {
          tenantId: input.tenantId,
          runId: execution.runId,
          executionId: execution.id,
          status: { in: ['pending', 'in-progress', 'in_progress'] },
        },
        data: {
          status: 'skipped',
          updatedAt: input.now,
        },
      })
    }
    if (typeof tx.issueClaim?.updateMany === 'function') {
      await tx.issueClaim.updateMany({
        where: {
          tenantId: input.tenantId,
          executionId: execution.id,
          releasedAt: null,
        },
        data: {
          releasedAt: input.now,
          releaseReason: 'ended',
          updatedAt: input.now,
        },
      })
    }

    const bindingRunning = Boolean(
      binding?.machineId &&
        !TERMINAL_BINDING_STATUSES.has(binding.runtimeStatus) &&
        (execution.status === 'running' ||
          LIVE_BINDING_STATUSES.has(binding.runtimeStatus) ||
          binding.pid !== null)
    )
    const signalMachineId = bindingRunning
      ? binding!.machineId!
      : (activeCommand?.machineId ?? null)

    if (signalMachineId) {
      let machineLabel =
        activeCommand?.machineId === signalMachineId
          ? activeCommand.machineLabel
          : null
      if (!machineLabel && typeof tx.machine?.findFirst === 'function') {
        const machine = await tx.machine.findFirst({
          where: { tenantId: input.tenantId, id: signalMachineId },
          select: { label: true },
        })
        machineLabel = machine?.label ?? null
      }
      const cancelCommand = await tx.daemonCommand.create({
        data: {
          id: input.cancelCommandId,
          tenantId: input.tenantId,
          machineId: signalMachineId,
          machineLabel,
          kind: 'cancel',
          status: 'pending',
          executionId: execution.id,
          runId: execution.runId,
          requestedByExecutionId: input.requestedByExecutionId,
          payload: {
            executionId: execution.id,
            reason: input.reason,
          } as Prisma.InputJsonValue,
          createdAt: input.now,
          expiresAt: input.expiresAt,
          updatedAt: input.now,
        },
      })
      return {
        status: 'ok' as const,
        executionId: execution.id,
        cancelledCommands,
        cancelCommand,
        ownerMachineId: signalMachineId,
        action: 'cancelled_and_signaled' as const,
      }
    }

    const pendingMachineId = pendingCommands[0]?.machineId ?? null
    return {
      status: 'ok' as const,
      executionId: execution.id,
      cancelledCommands,
      cancelCommand: null,
      ownerMachineId: pendingMachineId,
      action:
        cancelledCommands > 0
          ? ('cancelled_pending' as const)
          : ('cancelled_unowned' as const),
    }
  })
}

/** How far back a relaunch looks through earlier retries for the first start. */
const RELAUNCH_CHAIN_LIMIT = 10

/**
 * What a relaunch copies from an ended worker: the Execution, the last remote
 * start (machine and folder), its Issue claim, and the first newer attempt at
 * the same Brief under the same parent. A retry whose own start failed never
 * got a start of its own, so the start is looked up through the attempts it
 * retried, by their `relaunch:` source references.
 */
export async function findRelaunchSource(tenantId: string, executionId: string) {
  const execution = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: {
      id: true,
      runId: true,
      role: true,
      briefId: true,
      parentExecutionId: true,
      launchedByExecutionId: true,
      status: true,
      finishedAt: true,
      sessionOutcome: true,
      harnessKey: true,
      modelKey: true,
      rawModelIdentifier: true,
      rawReasoningEffort: true,
      sourceRef: true,
      createdAt: true,
    },
  })
  if (!execution) return null
  const [claim, newer] = await Promise.all([
    prisma.issueClaim.findFirst({
      where: { tenantId, executionId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { accountLabel: true, repository: true, branch: true },
    }),
    execution.parentExecutionId && execution.briefId
      ? prisma.execution.findFirst({
          where: {
            tenantId,
            parentExecutionId: execution.parentExecutionId,
            briefId: execution.briefId,
            role: execution.role,
            createdAt: { gt: execution.createdAt },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, sourceRef: true },
        })
      : null,
  ])
  let start: { machineId: string; payload: unknown } | null = null
  let current: { id: string; sourceRef: string | null } | null = execution
  for (let hop = 0; current && hop < RELAUNCH_CHAIN_LIMIT; hop++) {
    start = await prisma.daemonCommand.findFirst({
      where: { tenantId, executionId: current.id, kind: 'delegate_start' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { machineId: true, payload: true },
    })
    if (start) break
    const retried: string | undefined =
      current.sourceRef?.match(/:relaunch:([^:]+)$/)?.[1]
    current = retried
      ? await prisma.execution.findFirst({
          where: { tenantId, id: retried },
          select: { id: true, sourceRef: true },
        })
      : null
  }
  return { execution, start, claim, newer }
}

/** The start already queued for an Execution, if any. */
export function findDelegateStart(tenantId: string, executionId: string) {
  return prisma.daemonCommand.findFirst({
    where: { tenantId, executionId, kind: 'delegate_start' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, machineLabel: true },
  })
}

/**
 * Runs one relaunch of an Execution at a time, so two presses of Retry
 * cannot both start the same new attempt.
 */
export function withRelaunchLock<T>(
  tenantId: string,
  executionId: string,
  work: () => Promise<T>
) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`relaunch:${tenantId}:${executionId}`}, 0))`
      return work()
    },
    { maxWait: 2_000, timeout: 60_000 }
  )
}

/**
 * Marks a retry that never got a start as a launch that could not start, the
 * way the daemon marks one, so the live view shows it as a failed launch with
 * its own Retry.
 */
export async function recordRetryNotStarted(
  tenantId: string,
  executionId: string
) {
  const binding = await prisma.executionRuntimeBinding.findFirst({
    where: { tenantId, executionId },
    select: { metadata: true },
  })
  if (!binding) return
  const metadata =
    binding.metadata &&
    typeof binding.metadata === 'object' &&
    !Array.isArray(binding.metadata)
      ? (binding.metadata as Prisma.JsonObject)
      : {}
  await prisma.executionRuntimeBinding.updateMany({
    where: { tenantId, executionId },
    data: {
      metadata: {
        ...metadata,
        endFace: {
          reason: 'never started',
          resetsAt: null,
          cause: 'startup-failed',
        },
      } as Prisma.InputJsonObject,
    },
  })
}
