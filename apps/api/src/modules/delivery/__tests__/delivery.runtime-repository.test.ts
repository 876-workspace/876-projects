import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    run: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    execution: { findFirst: vi.fn(), update: vi.fn() },
    executionRuntimeBinding: { create: vi.fn(), update: vi.fn() },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))

import { updateProcessRuntime } from '../delivery.repository.js'

describe('updateProcessRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
  })

  it('persists provider, authority, harness, threadRef, and runRef on creation and preserves projects authority', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      status: 'running',
      startedAt: 100n,
      runtimeBinding: null,
    })

    const created = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      provider: 't3',
      authority: 'external',
      harness: 'codex',
      threadRef: 'thr_1',
      runRef: 'turn_1',
      machineId: 'mach_1',
      updatedAt: 200n,
    })
    expect(created).toEqual({ kind: 'updated', runtimeStatus: 'pending' })
    expect(mocks.tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        executionId: 'agex_1',
        provider: 't3',
        authority: 'external',
        harness: 'codex',
        threadRef: 'thr_1',
        runRef: 'turn_1',
        machineId: 'mach_1',
      }),
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_2',
      status: 'running',
      startedAt: 100n,
      runtimeBinding: {
        executionId: 'agex_2',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 150n,
        runtimeUpdatedAt: 150n,
        metadata: null,
      },
    })

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_2',
      provider: 't3',
      authority: 'observed',
      threadRef: 'thr_2',
      updatedAt: 210n,
    })
    const updateData =
      mocks.tx.executionRuntimeBinding.update.mock.calls[0]![0].data
    expect(updateData).toMatchObject({ provider: 't3', threadRef: 'thr_2' })
    expect(updateData).not.toHaveProperty('authority')
  })

  it('allows metadata.t3Stopped updates on exited bindings while still rejecting exited heartbeats', async () => {
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_exited',
      status: 'completed',
      startedAt: 100n,
      runtimeBinding: {
        executionId: 'agex_exited',
        authority: 'external',
        runtimeStatus: 'exited',
        heartbeatAt: 150n,
        runtimeUpdatedAt: 180n,
        metadata: { environmentUrl: 'https://t3.example.test' },
      },
    })

    const stopped = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_exited',
      metadata: { t3Stopped: true },
      updatedAt: 220n,
    })
    expect(stopped).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: { executionId: 'agex_exited' },
      data: {
        metadata: {
          environmentUrl: 'https://t3.example.test',
          t3Stopped: true,
        },
      },
    })

    const heartbeatRejected = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_exited',
      heartbeat: true,
      metadata: { t3Stopped: true },
      updatedAt: 230n,
    })
    expect(heartbeatRejected).toEqual({
      kind: 'terminal',
      currentStatus: 'exited',
    })
  })
  it('records the harness on an Execution that launched without one, and never overwrites it', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_p',
      status: 'running',
      startedAt: 100n,
      harnessKey: null,
      runtimeBinding: null,
    })
    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_p',
      harness: 'antigravity',
      updatedAt: 300n,
    })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_p' },
      data: { harnessKey: 'antigravity', updatedAt: 300n },
    })

    mocks.tx.execution.update.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_q',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'claude-code',
      runtimeBinding: null,
    })
    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_q',
      harness: 'antigravity',
      updatedAt: 310n,
    })
    expect(mocks.tx.execution.update).not.toHaveBeenCalled()
  })
})
