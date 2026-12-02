import type {
  DaemonCommandResult,
  DelegateStartPayload,
  HeavyJobPayload,
} from '@876/projects/contracts'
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
  kind: 'heavy_job' | 'resume' | 'delegate_start'
  requestedByExecutionId: string | null
  executionId: string | null
  runId: string | null
  payload: HeavyJobPayload | DelegateStartPayload | Record<string, unknown>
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
