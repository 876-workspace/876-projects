import { beforeEach, describe, expect, it, vi } from 'vitest'

const { daemonCommand, transaction } = vi.hoisted(() => {
  const tx = {
    daemonCommand: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
  }
  return {
    daemonCommand: {
      ...tx.daemonCommand,
      create: vi.fn(),
      findMany: vi.fn(),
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
})
