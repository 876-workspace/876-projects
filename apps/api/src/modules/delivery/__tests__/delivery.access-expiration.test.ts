import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    run: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    execution: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    executionRuntimeBinding: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    executionLaunchProvenance: { updateMany: vi.fn() },
    delegationToken: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    delegationAccessRequest: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    runTask: { updateMany: vi.fn() },
    runTaskAttempt: { updateMany: vi.fn() },
    deliveryEvent: { create: vi.fn() },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
      execution: { findFirst: vi.fn() },
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))

import {
  decideAccessRequest,
  revokeDelegationToken,
  updateExecutionIfStatus,
  updateProcessRuntime,
} from '../delivery.repository.js'

describe('delegation access request expiration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({
      id: 'run_1',
      issueId: 'iss_1',
      projectId: 'proj_1',
      status: 'implementing',
    })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.delegationAccessRequest.updateMany.mockResolvedValue({ count: 1 })
    mocks.tx.runTask.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runTaskAttempt.updateMany.mockResolvedValue({ count: 0 })
  })

  it('marks a pending request expired when deciding on a terminal execution and keeps not-found for the caller', async () => {
    mocks.tx.delegationAccessRequest.findFirst.mockResolvedValue({
      id: 'dlar_1',
      executionId: 'agex_child',
      parentExecutionId: 'agex_parent',
      tokenId: 'dtok_1',
      status: 'pending',
    })
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_child',
      status: 'completed',
      finishedAt: 900n,
    })
    mocks.tx.delegationToken.findFirst.mockResolvedValue({
      id: 'dtok_1',
      readIssueIds: [],
      extraIssueGrants: [],
      capabilities: [],
    })

    const result = await decideAccessRequest({
      tenantId: 'ten_1',
      runId: 'run_1',
      requestId: 'dlar_1',
      parentExecutionId: 'agex_parent',
      approve: true,
      reason: null,
      timestamp: 1000n,
    })

    expect(result).toBe('not-found')
    expect(mocks.tx.delegationAccessRequest.update).toHaveBeenCalledWith({
      where: { id: 'dlar_1' },
      data: {
        status: 'expired',
        decidedAt: 1000n,
      },
    })
    expect(mocks.tx.delegationToken.update).not.toHaveBeenCalled()
  })

  it('marks a pending request expired when deciding after the delegated token has expired or been revoked', async () => {
    mocks.tx.delegationAccessRequest.findFirst.mockResolvedValue({
      id: 'dlar_2',
      executionId: 'agex_child',
      parentExecutionId: 'agex_parent',
      tokenId: 'dtok_expired',
      status: 'pending',
    })
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_child',
      status: 'running',
      finishedAt: null,
    })
    mocks.tx.delegationToken.findFirst.mockResolvedValue(null)

    const result = await decideAccessRequest({
      tenantId: 'ten_1',
      runId: 'run_1',
      requestId: 'dlar_2',
      parentExecutionId: 'agex_parent',
      approve: false,
      reason: 'Too late',
      timestamp: 1200n,
    })

    expect(result).toBe('not-found')
    expect(mocks.tx.delegationAccessRequest.update).toHaveBeenCalledWith({
      where: { id: 'dlar_2' },
      data: {
        status: 'expired',
        decidedAt: 1200n,
      },
    })
  })

  it('expires pending access requests in the same transaction when updateExecutionIfStatus ends an execution', async () => {
    mocks.prisma.execution.findFirst.mockResolvedValue({
      runId: 'run_1',
      stepId: null,
      briefId: null,
    })
    mocks.tx.execution.updateManyAndReturn.mockResolvedValue([
      {
        id: 'agex_child',
        tenantId: 'ten_1',
        runId: 'run_1',
        status: 'failed',
        finishedAt: 1500n,
        updatedAt: 1500n,
      },
    ])

    const updated = await updateExecutionIfStatus(
      'ten_1',
      'agex_child',
      'running',
      {
        status: 'failed',
        finishedAt: 1500n,
        updatedAt: 1500n,
      }
    )

    expect(updated?.status).toBe('failed')
    expect(mocks.tx.delegationAccessRequest.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        executionId: { in: ['agex_child'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 1500n,
      },
    })
  })

  it('expires pending access requests when updateProcessRuntime transitions an execution to an ended status', async () => {
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_child',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_child',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 150n,
        runtimeUpdatedAt: 150n,
        metadata: null,
      },
    })

    const result = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_child',
      runtimeStatus: 'lost',
      terminationReason: 'lost: worker process disappeared',
      updatedAt: 2000n,
    })

    expect(result).toEqual({ kind: 'updated', runtimeStatus: 'lost' })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_child' },
      data: {
        status: 'failed',
        sessionOutcome: 'failed',
        terminationReason: 'lost: worker process disappeared',
        finishedAt: 2000n,
        updatedAt: 2000n,
      },
    })
    expect(mocks.tx.delegationAccessRequest.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        executionId: { in: ['agex_child'] },
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 2000n,
      },
    })
  })

  it('expires pending access requests in the same transaction when revoking a delegation token', async () => {
    mocks.tx.delegationToken.findFirst.mockResolvedValue({
      id: 'dtok_1',
      tenantId: 'ten_1',
      revokedAt: null,
    })
    mocks.tx.delegationToken.update.mockResolvedValue({
      id: 'dtok_1',
      tenantId: 'ten_1',
      revokedAt: 2500n,
    })

    const revoked = await revokeDelegationToken('ten_1', 'dtok_1', 2500n)

    expect(revoked?.revokedAt).toBe(2500n)
    expect(mocks.tx.delegationAccessRequest.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        tokenId: 'dtok_1',
        status: 'pending',
      },
      data: {
        status: 'expired',
        decidedAt: 2500n,
      },
    })
  })
})
