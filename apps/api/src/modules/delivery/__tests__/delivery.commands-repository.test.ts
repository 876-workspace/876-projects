import { beforeEach, describe, expect, it, vi } from 'vitest'

const { daemonCommand, transaction, tx } = vi.hoisted(() => {
  const tx = {
    daemonCommand: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    execution: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    executionRuntimeBinding: {
      findFirst: vi.fn(),
    },
    machine: {
      findFirst: vi.fn(),
    },
    runTask: {
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    runTaskAttempt: {
      updateMany: vi.fn(),
    },
    issueClaim: {
      updateMany: vi.fn(),
    },
  }
  return {
    daemonCommand: {
      ...tx.daemonCommand,
    },
    transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    tx,
  }
})

vi.mock('../../../db/index.js', () => ({
  prisma: {
    daemonCommand,
    $transaction: transaction,
  },
}))

import * as repository from '../delivery.commands-repository.js'

const baseRow = {
  id: 'dcmd_1',
  tenantId: 'ten_1',
  machineId: 'mach_1',
  machineLabel: 'hz-1',
  kind: 'heavy_job',
  status: 'pending',
  executionId: null,
  runId: null,
  requestedByExecutionId: null,
  payload: { key: 'test:sdk' },
  result: null,
  createdAt: 100n,
  acknowledgedAt: null,
  startedAt: null,
  finishedAt: null,
  expiresAt: 500n,
  updatedAt: 100n,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('delivery.commands-repository', () => {
  it('acknowledges pending commands idempotently, rejects wrong machine/terminal/expired, and enforces remoteContinue for resume', async () => {
    daemonCommand.findFirst
      .mockResolvedValueOnce(baseRow)
      .mockResolvedValueOnce({ ...baseRow, status: 'acknowledged', acknowledgedAt: 120n })
    daemonCommand.updateMany.mockResolvedValueOnce({ count: 1 })

    const acked = await repository.acknowledgeDaemonCommand({
      tenantId: 'ten_1',
      commandId: 'dcmd_1',
      expectedMachineId: 'mach_1',
      remoteContinueEnabled: false,
      now: 120n,
    })
    expect(acked).toEqual({
      status: 'ok',
      row: { ...baseRow, status: 'acknowledged', acknowledgedAt: 120n },
    })

    daemonCommand.findFirst.mockResolvedValueOnce({
      ...baseRow,
      status: 'acknowledged',
      acknowledgedAt: 120n,
    })
    expect(
      await repository.acknowledgeDaemonCommand({
        tenantId: 'ten_1',
        commandId: 'dcmd_1',
        remoteContinueEnabled: false,
        now: 125n,
      })
    ).toEqual({
      status: 'ok',
      row: { ...baseRow, status: 'acknowledged', acknowledgedAt: 120n },
    })

    daemonCommand.findFirst.mockResolvedValueOnce(baseRow)
    expect(
      await repository.acknowledgeDaemonCommand({
        tenantId: 'ten_1',
        commandId: 'dcmd_1',
        expectedMachineId: 'mach_other',
        remoteContinueEnabled: false,
        now: 125n,
      })
    ).toEqual({ status: 'forbidden' })

    daemonCommand.findFirst.mockResolvedValueOnce({
      ...baseRow,
      kind: 'resume',
      executionId: 'agex_1',
      runId: 'imprun_1',
    })
    expect(
      await repository.acknowledgeDaemonCommand({
        tenantId: 'ten_1',
        commandId: 'dcmd_1',
        remoteContinueEnabled: false,
        now: 125n,
      })
    ).toEqual({ status: 'forbidden' })

    daemonCommand.findFirst.mockResolvedValueOnce({
      ...baseRow,
      expiresAt: 120n,
    })
    daemonCommand.updateMany.mockResolvedValueOnce({ count: 1 })
    expect(
      await repository.acknowledgeDaemonCommand({
        tenantId: 'ten_1',
        commandId: 'dcmd_1',
        remoteContinueEnabled: false,
        now: 125n,
      })
    ).toEqual({ status: 'terminal' })
  })

  it('transitions running -> succeeded and rejects updates after terminal state', async () => {
    daemonCommand.findFirst
      .mockResolvedValueOnce({ ...baseRow, status: 'acknowledged', acknowledgedAt: 110n })
      .mockResolvedValueOnce({
        ...baseRow,
        status: 'running',
        acknowledgedAt: 110n,
        startedAt: 120n,
      })
    daemonCommand.updateMany.mockResolvedValueOnce({ count: 1 })

    const running = await repository.recordDaemonCommandResult({
      tenantId: 'ten_1',
      commandId: 'dcmd_1',
      expectedMachineId: 'mach_1',
      status: 'running',
      result: null,
      now: 120n,
    })
    expect(running.status).toBe('ok')

    const resultPayload = {
      exitCode: 0,
      busy: false,
      outputTail: 'ok',
      worktreeRemoved: true,
      error: null,
    }
    daemonCommand.findFirst
      .mockResolvedValueOnce({
        ...baseRow,
        status: 'running',
        acknowledgedAt: 110n,
        startedAt: 120n,
      })
      .mockResolvedValueOnce({
        ...baseRow,
        status: 'succeeded',
        acknowledgedAt: 110n,
        startedAt: 120n,
        finishedAt: 150n,
        result: resultPayload,
      })
    daemonCommand.updateMany.mockResolvedValueOnce({ count: 1 })

    const finished = await repository.recordDaemonCommandResult({
      tenantId: 'ten_1',
      commandId: 'dcmd_1',
      status: 'succeeded',
      result: resultPayload,
      now: 150n,
    })
    expect(finished).toEqual({
      status: 'ok',
      row: expect.objectContaining({ status: 'succeeded', result: resultPayload }),
    })

    daemonCommand.findFirst.mockResolvedValueOnce({
      ...baseRow,
      status: 'succeeded',
      finishedAt: 150n,
      result: resultPayload,
    })
    expect(
      await repository.recordDaemonCommandResult({
        tenantId: 'ten_1',
        commandId: 'dcmd_1',
        status: 'failed',
        result: { ...resultPayload, exitCode: 1 },
        now: 160n,
      })
    ).toEqual({ status: 'terminal' })
  })

  it('cancels a pending remote execution and marks its pending command cancelled (PROJ-706)', async () => {
    tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_pending',
      runId: 'imprun_1',
      status: 'queued',
      finishedAt: null,
      sessionOutcome: null,
    })
    tx.daemonCommand.findMany.mockResolvedValueOnce([
      { id: 'dcmd_del_1', machineId: 'mach_remote' },
    ])
    tx.daemonCommand.updateMany.mockResolvedValueOnce({ count: 1 })
    tx.executionRuntimeBinding.findFirst.mockResolvedValueOnce(null)
    tx.daemonCommand.findFirst.mockResolvedValueOnce(null)
    tx.execution.update.mockResolvedValueOnce({ id: 'agex_pending' })

    const res = await repository.cancelExecutionWithCommands({
      tenantId: 'ten_1',
      executionId: 'agex_pending',
      reason: 'operator cancel',
      requestedByExecutionId: 'agex_orch',
      cancelCommandId: 'dcmd_cancel_unused',
      now: 200n,
      expiresAt: 500n,
    })

    expect(res).toEqual({
      status: 'ok',
      executionId: 'agex_pending',
      cancelledCommands: 1,
      cancelCommand: null,
      ownerMachineId: 'mach_remote',
      action: 'cancelled_pending',
    })
    expect(tx.daemonCommand.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['dcmd_del_1'] },
        }),
        data: expect.objectContaining({
          status: 'cancelled',
          finishedAt: 200n,
        }),
      })
    )
    expect(tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_pending' },
      data: expect.objectContaining({
        status: 'canceled',
        sessionOutcome: 'canceled',
        finishedAt: 200n,
      }),
    })
    expect(tx.daemonCommand.create).not.toHaveBeenCalled()
  })

  it('cancels a running remote execution and creates a cancel command for its owning daemon (PROJ-706)', async () => {
    tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_running',
      runId: 'imprun_1',
      status: 'running',
      finishedAt: null,
      sessionOutcome: null,
    })
    tx.daemonCommand.findMany.mockResolvedValueOnce([])
    tx.executionRuntimeBinding.findFirst.mockResolvedValueOnce({
      machineId: 'mach_remote',
      runtimeStatus: 'running',
      pid: 4321,
    })
    tx.daemonCommand.findFirst.mockResolvedValueOnce(null)
    tx.machine.findFirst.mockResolvedValueOnce({ label: 'foxy-boxy' })
    tx.execution.update.mockResolvedValueOnce({ id: 'agex_running' })
    const createdCancel = {
      id: 'dcmd_cancel_2',
      tenantId: 'ten_1',
      machineId: 'mach_remote',
      machineLabel: 'foxy-boxy',
      kind: 'cancel',
      status: 'pending',
      executionId: 'agex_running',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_orch',
      payload: { executionId: 'agex_running', reason: 'stop remote' },
      result: null,
      createdAt: 300n,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 600n,
      updatedAt: 300n,
    }
    tx.daemonCommand.create.mockResolvedValueOnce(createdCancel)

    const res = await repository.cancelExecutionWithCommands({
      tenantId: 'ten_1',
      executionId: 'agex_running',
      reason: 'stop remote',
      requestedByExecutionId: 'agex_orch',
      cancelCommandId: 'dcmd_cancel_2',
      now: 300n,
      expiresAt: 600n,
    })

    expect(res).toEqual({
      status: 'ok',
      executionId: 'agex_running',
      cancelledCommands: 0,
      cancelCommand: createdCancel,
      ownerMachineId: 'mach_remote',
      action: 'cancelled_and_signaled',
    })
    expect(tx.daemonCommand.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'dcmd_cancel_2',
        kind: 'cancel',
        machineId: 'mach_remote',
        machineLabel: 'foxy-boxy',
        executionId: 'agex_running',
      }),
    })
  })
})
