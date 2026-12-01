import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RUNNING_LEASE_SECONDS } from './execution-request.policy.js'

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    runDispatchItem: {
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    runDispatchAttempt: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    machine: {
      findMany: vi.fn(),
    },
    execution: {
      count: vi.fn(),
      findFirst: vi.fn(),
    },
    executionRuntimeBinding: {
      findMany: vi.fn(),
    },
    issueClaim: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  }
  const prisma = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    run: { findFirst: vi.fn() },
    execution: { findFirst: vi.fn(), findMany: vi.fn() },
    issue: { findMany: vi.fn() },
    machine: { findMany: vi.fn() },
    executionRuntimeBinding: { findMany: vi.fn() },
    runDispatchItem: {
      createMany: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
    },
  }
  return { tx, prisma }
})

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))

import {
  claimExecutionRequest,
  executionBoard,
  postExecutionRequest,
} from './execution-request.service.js'

describe('execution-request.service (PROJ-246)', () => {
  const tenantId = 'tnt_1'
  const now = 20_000

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.$queryRaw.mockResolvedValue([])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.machine.findMany.mockResolvedValue([])
    mocks.tx.execution.count.mockResolvedValue(0)
    mocks.tx.execution.findFirst.mockResolvedValue(null)
    mocks.tx.executionRuntimeBinding.findMany.mockResolvedValue([])
    mocks.tx.issueClaim.findFirst.mockResolvedValue(null)
    mocks.tx.issueClaim.findMany.mockResolvedValue([])
    mocks.prisma.execution.findFirst.mockResolvedValue(null)
    mocks.prisma.execution.findMany.mockResolvedValue([])
    mocks.prisma.issue.findMany.mockResolvedValue([])
    mocks.prisma.machine.findMany.mockResolvedValue([])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValue([])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValue([])
  })

  it('canonicalizes duplicate machine rows on the board and rolls aliased requests onto the active online machine', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'hz-main',
        label: 'hz-main',
        osFingerprint: null,
        sampledAt: null,
        lastHeartbeatAt: null,
        updatedAt: 100n,
        createdAt: 100n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: null,
        enrollments: [],
      },
      {
        id: 'mch_hz_revoked',
        label: 'hz-main',
        osFingerprint: 'fp_hz',
        sampledAt: 1000n,
        lastHeartbeatAt: 1000n,
        updatedAt: 1000n,
        createdAt: 1000n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: null,
        enrollments: [{ revokedAt: 5000n }],
      },
      {
        id: 'mch_hz_live',
        label: 'hz-main',
        osFingerprint: 'fp_hz',
        sampledAt: BigInt(now - 10),
        lastHeartbeatAt: BigInt(now - 10),
        updatedAt: BigInt(now - 10),
        createdAt: 5000n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: [{ executionId: 'agex_worker', pid: 501 }],
        enrollments: [{ revokedAt: null }],
      },
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_1',
        tenantId,
        runId: 'run_1',
        parentExecutionId: 'agex_orch',
        issueId: 'iss_proj246',
        taskId: 'agex_worker',
        briefId: 'brf_1',
        spec: {},
        policy: {},
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        machineId: 'mch_hz_revoked',
        memoryMb: 1500,
        leaseId: 'lease_1',
        leaseExpiresAt: BigInt(now + 300),
        attemptCount: 1,
        expiresAt: null,
        createdAt: BigInt(now - 120),
        updatedAt: BigInt(now - 60),
      },
    ])
    mocks.prisma.execution.findMany.mockResolvedValueOnce([
      {
        id: 'agex_worker',
        runId: 'run_1',
        assignedIssueId: 'iss_proj246',
        run: { issueId: 'iss_proj246' },
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_proj246', identifier: 'PROJ-246' },
    ])

    const board = await executionBoard(tenantId, undefined, now)

    expect(board.machines).toHaveLength(1)
    expect(board.machines[0]).toMatchObject({
      machineId: 'mch_hz_live',
      label: 'hz-main',
      online: true,
    })
    expect(board.machines[0]!.requests).toHaveLength(1)
    expect(board.machines[0]!.requests[0]).toMatchObject({
      key: 'agex_worker',
      machineId: 'mch_hz_live',
      state: 'running',
      reasonCode: null,
      issueIdentifier: 'PROJ-246',
    })
  })

  it('keeps lapsed live workers running on an online machine and never stamps MACHINE_OFFLINE while online', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_online',
        label: 'hz-main',
        osFingerprint: 'fp_hz',
        sampledAt: BigInt(now - 5),
        lastHeartbeatAt: BigInt(now - 5),
        updatedAt: BigInt(now - 5),
        createdAt: 100n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: [{ executionId: 'agex_obs', pid: 601 }],
        enrollments: [{ revokedAt: null }],
      },
      {
        id: 'mch_offline',
        label: 'foxy-boxy',
        osFingerprint: 'fp_foxy',
        sampledAt: BigInt(now - 1000),
        lastHeartbeatAt: BigInt(now - 1000),
        updatedAt: BigInt(now - 1000),
        createdAt: 100n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: null,
        enrollments: [{ revokedAt: null }],
      },
    ])
    const baseItem = {
      tenantId,
      runId: 'run_1',
      parentExecutionId: 'agex_orch',
      issueId: 'iss_244',
      briefId: 'brf_1',
      spec: {},
      policy: {},
      memoryMb: 1500,
      leaseId: 'lease_1',
      leaseExpiresAt: BigInt(now - 30),
      attemptCount: 1,
      expiresAt: null,
      createdAt: BigInt(now - 900),
      updatedAt: BigInt(now - 630),
    }
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        ...baseItem,
        id: 'rdi_obs',
        taskId: 'agex_obs',
        machineId: 'mch_online',
        state: 'recovering',
        reasonCode: 'MACHINE_OFFLINE',
        reasonDetail: 'lease lapsed',
      },
      {
        ...baseItem,
        id: 'rdi_bind',
        taskId: 'agex_bind',
        machineId: 'mch_online',
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
      },
      {
        ...baseItem,
        id: 'rdi_unconfirmed',
        taskId: 'agex_unconfirmed',
        machineId: 'mch_online',
        state: 'recovering',
        reasonCode: 'MACHINE_OFFLINE',
        reasonDetail: 'lease lapsed',
      },
      {
        ...baseItem,
        id: 'rdi_off',
        taskId: 'agex_off',
        machineId: 'mch_offline',
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
      },
    ])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValueOnce([
      {
        executionId: 'agex_bind',
        machineId: 'mch_online',
        pid: 602,
        heartbeatAt: BigInt(now - 20),
        runtimeUpdatedAt: BigInt(now - 20),
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_244', identifier: 'PROJ-244' },
    ])

    const board = await executionBoard(tenantId, undefined, now)
    const onlineMachine = board.machines.find((m) => m.machineId === 'mch_online')!
    const offlineMachine = board.machines.find((m) => m.machineId === 'mch_offline')!

    expect(onlineMachine.online).toBe(true)
    expect(onlineMachine.requests.find((r) => r.key === 'agex_obs')).toMatchObject({
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
    })
    expect(onlineMachine.requests.find((r) => r.key === 'agex_bind')).toMatchObject({
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
    })
    expect(
      onlineMachine.requests.find((r) => r.key === 'agex_unconfirmed')
    ).toMatchObject({
      state: 'recovering',
      reasonCode: null,
    })

    expect(offlineMachine.online).toBe(false)
    expect(offlineMachine.requests.find((r) => r.key === 'agex_off')).toMatchObject({
      state: 'recovering',
      reasonCode: 'MACHINE_OFFLINE',
    })
  })

  it('renews a lapsed live worker on another online machine during claim instead of marking it MACHINE_OFFLINE', async () => {
    // 1st findMany in expireAndReconcile: lapsedItems
    // 2nd findMany in expireAndReconcile: holding on calling machine (empty)
    // 3rd findMany in claim: holding on calling machine (empty)
    // 4th findMany in claim: waitingRows on calling machine (empty)
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([
        { id: 'rdi_other_live', taskId: 'agex_live', machineId: 'mch_a', state: 'running' },
        { id: 'rdi_other_off', taskId: 'agex_off', machineId: 'mch_off', state: 'running' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    mocks.tx.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_a',
        sampledAt: BigInt(now - 10),
        lastHeartbeatAt: BigInt(now - 10),
        observedProcesses: [{ executionId: 'agex_live', pid: 700 }],
      },
      {
        id: 'mch_off',
        sampledAt: BigInt(now - 900),
        lastHeartbeatAt: BigInt(now - 900),
        observedProcesses: null,
      },
    ])

    await claimExecutionRequest(
      tenantId,
      'mch_b',
      {
        capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
        live: [],
        holds: [],
        keys: [],
      },
      now
    )

    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_other_live'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: BigInt(now + RUNNING_LEASE_SECONDS),
        updatedAt: BigInt(now),
      },
    })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_other_off'] } },
      data: expect.objectContaining({
        state: 'recovering',
        reasonCode: 'MACHINE_OFFLINE',
      }),
    })
  })

  it('attributes posted and serialized requests to Execution.assignedIssueId rather than the standing bucket Run', async () => {
    mocks.prisma.run.findFirst.mockResolvedValueOnce({
      id: 'run_inv235',
      issueId: 'iss_inv235',
    })
    mocks.prisma.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_proj244',
      runId: 'run_proj244',
      assignedIssueId: 'iss_proj244',
      run: { issueId: 'iss_proj244' },
    })
    const createdRow = {
      id: 'rdi_new',
      tenantId,
      runId: 'run_proj244',
      parentExecutionId: 'agex_orch',
      issueId: 'iss_proj244',
      taskId: 'agex_proj244',
      briefId: 'brf_244',
      spec: {},
      policy: {},
      state: 'requested',
      reasonCode: null,
      reasonDetail: null,
      machineId: 'mch_1',
      memoryMb: 1500,
      leaseId: null,
      leaseExpiresAt: null,
      attemptCount: 0,
      expiresAt: BigInt(now + 7200),
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    }
    mocks.prisma.runDispatchItem.findUniqueOrThrow.mockResolvedValueOnce(createdRow)
    mocks.prisma.execution.findMany.mockResolvedValueOnce([
      {
        id: 'agex_proj244',
        runId: 'run_proj244',
        assignedIssueId: 'iss_proj244',
        run: { issueId: 'iss_inv235' },
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_proj244', identifier: 'PROJ-244' },
    ])

    const res = await postExecutionRequest(
      tenantId,
      {
        key: 'agex_proj244',
        runId: 'run_inv235',
        parentExecutionId: 'agex_orch',
        briefId: 'brf_244',
        machineId: 'mch_1',
        memoryMb: 1500,
        after: [],
        routes: [],
        scopePaths: [],
      },
      now
    )

    expect(res.error).toBeNull()
    expect(mocks.prisma.runDispatchItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          runId: 'run_proj244',
          issueId: 'iss_proj244',
          taskId: 'agex_proj244',
        }),
      ],
      skipDuplicates: true,
    })
    expect(res.data).toMatchObject({
      runId: 'run_proj244',
      issueId: 'iss_proj244',
      issueIdentifier: 'PROJ-244',
    })
  })
})
