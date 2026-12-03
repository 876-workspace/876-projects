import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    run: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    execution: { findFirst: vi.fn(), update: vi.fn() },
    executionRuntimeBinding: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    executionLaunchProvenance: { updateMany: vi.fn() },
    runDispatchItem: { findMany: vi.fn(), updateMany: vi.fn() },
    runDispatchAttempt: { updateMany: vi.fn() },
    delegationAccessRequest: {
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))

import {
  bindExecutionRuntime,
  updateProcessRuntime,
} from '../delivery.repository.js'

describe('updateProcessRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
  })

  it('records the daemon host and PID when the child connects before the spawn write', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_remote',
      status: 'running',
      runtimeBinding: {
        authority: 'projects',
        runtimeStatus: 'connected',
        machineId: 'mch_parent',
        heartbeatAt: 150n,
      },
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([{ id: 'rdi_1' }])

    expect(await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_remote',
      runtimeStatus: 'starting',
      pid: 123,
      pidStartTime: '456',
      machineId: 'mch_worker',
      updatedAt: 200n,
    })).toEqual({ kind: 'updated', runtimeStatus: 'connected' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          machineId: 'mch_worker',
          pid: 123,
          pidStartTime: '456',
          runtimeStatus: 'connected',
        }),
      })
    )
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ machineId: 'mch_worker', state: 'running' }),
      })
    )
  })

  it('stores the exit code and signal after a report ended the binding', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_reported',
      status: 'running',
      reportResult: 'completed',
      runtimeBinding: { runtimeStatus: 'exited', runtimeUpdatedAt: 150n },
    })

    expect(await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_reported',
      runtimeStatus: 'exited',
      exitCode: null,
      signal: 'SIGTERM',
      updatedAt: 200n,
    })).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          runtimeStatus: 'exited',
          exitCode: null,
          metadata: { signal: 'SIGTERM' },
        }),
      })
    )
    expect(mocks.tx.execution.update).not.toHaveBeenCalled()
  })

  it('repairs a live binding left by an older final report when its PID disappears', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_reported',
      status: 'running',
      reportResult: 'completed',
      runtimeBinding: { runtimeStatus: 'connected', runtimeUpdatedAt: 150n },
    })

    expect(await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_reported',
      runtimeStatus: 'lost',
      terminationReason: 'lost: worker process disappeared',
      updatedAt: 200n,
    })).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: {
        runtimeStatus: 'exited',
        runtimeUpdatedAt: 200n,
        heartbeatAt: null,
      } })
    )
    expect(mocks.tx.execution.update).not.toHaveBeenCalled()
  })

  it('ends a launch cancelled while queued as a cancelled session', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      runtimeBinding: null,
    })

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'cancelled',
      terminationReason: 'canceled: cancelled by orchestrator',
      updatedAt: 200n,
    })

    // The end-session call that follows is refused once finishedAt is set, so
    // this write is the only place the cancelled outcome can be recorded.
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_queued' },
      data: {
        status: 'canceled',
        sessionOutcome: 'cancelled',
        terminationReason: 'canceled: cancelled by orchestrator',
        finishedAt: 200n,
        updatedAt: 200n,
      },
    })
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

  it('renews active and recovering RunDispatchItem leases on runtime heartbeats and not on terminal exits', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_live',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_live',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 200n,
        runtimeUpdatedAt: 200n,
        metadata: null,
      },
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_1' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_live',
      heartbeat: true,
      updatedAt: 500n,
    })

    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_1'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1100n,
        updatedAt: 500n,
      },
    })
    expect(mocks.tx.runDispatchAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        itemId: { in: ['rdi_1'] },
        finishedAt: null,
      },
      data: { heartbeatAt: 500n, leaseExpiresAt: 1100n },
    })

    mocks.tx.runDispatchItem.findMany.mockClear()
    mocks.tx.runDispatchItem.updateMany.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_live',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_live',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 500n,
        runtimeUpdatedAt: 500n,
        metadata: null,
      },
    })

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_live',
      runtimeStatus: 'exited',
      updatedAt: 600n,
    })

    expect(mocks.tx.runDispatchItem.findMany).not.toHaveBeenCalled()
    expect(mocks.tx.runDispatchItem.updateMany).not.toHaveBeenCalled()
  })

  it('promotes queued or reserved RunDispatchItem rows to starting and running when runtime starts', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      harnessKey: 'codex',
      runtimeBinding: null,
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_queued' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'starting',
      pid: 4321,
      updatedAt: 700n,
    })

    expect(mocks.tx.runDispatchItem.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        taskId: 'agex_queued',
        state: { in: ['requested', 'queued', 'blocked', 'reserved'] },
      },
      select: { id: true },
    })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_queued'] } },
      data: {
        state: 'starting',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1300n,
        updatedAt: 700n,
      },
    })
    expect(mocks.tx.runDispatchAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        itemId: { in: ['rdi_queued'] },
        finishedAt: null,
      },
      data: { heartbeatAt: 700n, leaseExpiresAt: 1300n, workerPid: 4321 },
    })

    mocks.tx.runDispatchItem.findMany.mockClear()
    mocks.tx.runDispatchItem.updateMany.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_queued',
        authority: 'projects',
        runtimeStatus: 'starting',
        heartbeatAt: 700n,
        runtimeUpdatedAt: 700n,
        metadata: null,
      },
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_queued' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'running',
      updatedAt: 720n,
    })

    expect(mocks.tx.runDispatchItem.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        taskId: 'agex_queued',
        state: { notIn: ['completed', 'failed', 'cancelled', 'expired'] },
      },
      select: { id: true },
    })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_queued'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1320n,
        updatedAt: 720n,
      },
    })
  })
})

describe('bindExecutionRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
  })

  const baseBinding = {
    provider: 't3',
    authority: 'external' as const,
    taskRef: 'task_1',
    threadRef: 'thr_1',
    runRef: null,
    nodeRef: null,
    harness: 'codex',
    model: 'gpt-5',
    reasoningEffort: 'medium',
    accessMode: 'standard',
    metadata: null,
  }

  it('scopes runtime binding reads, updates and launch provenance writes by tenantId and tolerates non-null accountRef on retry', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce(null)

    const created = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      parentExecutionId: 'agex_parent',
      binding: baseBinding,
    })
    expect(created).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
    })
    expect(
      mocks.tx.executionLaunchProvenance.updateMany
    ).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', executionId: 'agex_1' },
      data: {
        resolvedHarness: 'codex',
        resolvedModel: 'gpt-5',
        resolvedEffort: 'medium',
        resolvedAccess: 'standard',
      },
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce({
      executionId: 'agex_1',
      tenantId: 'ten_1',
      ...baseBinding,
      accountRef: 'acct_hash_1',
      runtimeStatus: 'running',
      runtimeUpdatedAt: 100n,
      exitCode: null,
      terminationReason: null,
      pid: null,
      pidStartTime: null,
      account: null,
      machineId: null,
      heartbeatAt: 100n,
    })

    const retried = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      parentExecutionId: 'agex_parent',
      binding: { ...baseBinding, pid: 4321, machineId: 'mach_1' },
    })
    expect(retried).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      data: { pid: 4321, machineId: 'mach_1' },
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce({
      executionId: 'agex_1',
      tenantId: 'ten_1',
      ...baseBinding,
      accountRef: 'acct_hash_1',
    })

    const updated = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      binding: { ...baseBinding, model: 'gpt-5.4' },
    })
    expect(updated).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenLastCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      data: expect.objectContaining({ model: 'gpt-5.4' }),
    })
  })
})
