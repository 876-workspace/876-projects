import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
      findUnique: vi.fn(),
    },
    execution: {
      findMany: vi.fn(),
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
    machine: { findMany: vi.fn(), findFirst: vi.fn() },
    executionRuntimeBinding: { findMany: vi.fn() },
    runtimeSessionBinding: { findMany: vi.fn() },
    issueClaim: { findMany: vi.fn() },
    runDispatchItem: {
      createMany: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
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
  listExecutionRequests,
  moveExecutionRequest,
  postExecutionRequest,
} from './execution-request.service.js'

describe('execution-request.service (PROJ-246)', () => {
  const tenantId = 'tnt_1'
  const now = 20_000

  beforeEach(() => {
    vi.clearAllMocks()
    // clearAllMocks keeps unconsumed `mockResolvedValueOnce` values; drop them so tests cannot leak into each other.
    for (const mock of [
      mocks.prisma.execution.findMany,
      mocks.prisma.issue.findMany,
      mocks.prisma.machine.findMany,
      mocks.prisma.runDispatchItem.findMany,
      mocks.prisma.executionRuntimeBinding.findMany,
      mocks.prisma.issueClaim.findMany,
    ])
      mock.mockReset()
    mocks.tx.$queryRaw.mockResolvedValue([])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.machine.findMany.mockResolvedValue([])
    mocks.tx.machine.findUnique.mockResolvedValue(null)
    mocks.tx.execution.findMany.mockResolvedValue([])
    mocks.tx.executionRuntimeBinding.findMany.mockResolvedValue([])
    mocks.tx.issueClaim.findFirst.mockResolvedValue(null)
    mocks.tx.issueClaim.findMany.mockResolvedValue([])
    mocks.prisma.execution.findFirst.mockResolvedValue(null)
    mocks.prisma.execution.findMany.mockResolvedValue([])
    mocks.prisma.issue.findMany.mockResolvedValue([])
    mocks.prisma.machine.findMany.mockResolvedValue([])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValue([])
    mocks.prisma.runtimeSessionBinding.findMany.mockResolvedValue([])
    mocks.prisma.issueClaim.findMany.mockResolvedValue([])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValue([])
  })

  it('cannot claim work after retirement even if authorization preceded retirement', async () => {
    mocks.tx.machine.findUnique.mockResolvedValueOnce({ retiredAt: BigInt(now) })
    expect(await claimExecutionRequest(tenantId, 'mch_retired', {
      capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
      live: [],
      holds: [],
    }, now)).toEqual({ claimed: null, waiting: [], ended: [] })
    expect(mocks.tx.runDispatchItem.findMany).not.toHaveBeenCalled()
  })

  it('restricts the live board to machines that have not been retired', async () => {
    const board = await executionBoard(tenantId, undefined, now)
    expect(mocks.prisma.machine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId, retiredAt: null },
    }))
    expect(board.machines).toEqual([])
  })

  it('moves to the account the board names by its first 12 characters', async () => {
    const full = `ffcf86c807cd${'a'.repeat(52)}`
    const item = {
      id: 'item_1',
      machineId: 'mch_1',
      state: 'requested',
      spec: { routes: [{ machineId: 'mch_2', accountRef: full }] },
    }
    mocks.prisma.runDispatchItem.findFirst.mockResolvedValue(item)
    // Stop after the write: the reply is not what this test reads.
    mocks.prisma.runDispatchItem.findUniqueOrThrow.mockRejectedValue(
      new Error('written')
    )

    await expect(
      moveExecutionRequest(
        tenantId,
        'key_1',
        { machineId: 'mch_2', accountRef: full.slice(0, 12) },
        now
      )
    ).rejects.toThrow('written')

    expect(mocks.prisma.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          machineId: 'mch_2',
          spec: expect.objectContaining({ accountRef: full }),
        }),
      })
    )
  })

  it('leaves a retired machine off the board', async () => {
    const rows = [
      { id: 'mch_old', label: 'old-box', retiredAt: BigInt(now - 60) },
      { id: 'mch_new', label: 'new-box', retiredAt: null },
    ].map((row) => ({
      ...row,
      osFingerprint: row.id,
      sampledAt: BigInt(now - 10),
      lastHeartbeatAt: BigInt(now - 10),
      updatedAt: BigInt(now - 10),
      createdAt: 1n,
      ownerUserId: null,
      visibility: 'organization',
      observedProcesses: [],
      snapshot: null,
      facts: null,
      draining: false,
      enrollments: [{ revokedAt: null }],
    }))
    mocks.prisma.machine.findMany.mockImplementation(async ({ where }) =>
      rows.filter(
        (row) => where.retiredAt !== null || row.retiredAt === null
      )
    )

    const board = await executionBoard(tenantId, undefined, now)

    expect(board.machines.map((machine) => machine.label)).toEqual(['new-box'])
    expect(JSON.stringify(board)).not.toMatch(/mch_old|old-box/)
  })

  it('derives claim holder state and age even without a machine or an owner name', async () => {
    const claim = {
      executionId: 'agex_holder',
      ownerUserId: null,
      ownerName: null,
      startedAt: BigInt(now - 600),
      issue: { identifier: 'PROJ-300', creatorActorId: null },
      execution: {
        startedAt: BigInt(now - 600),
        createdAt: BigInt(now - 600),
        lastServerActivityAt: BigInt(now - 300),
        run: { status: 'implementing' },
        runtimeBinding: null,
      },
    }
    mocks.prisma.issueClaim.findMany.mockResolvedValue([
      claim,
      {
        ...claim,
        executionId: 'agex_active',
        execution: {
          ...claim.execution,
          lastServerActivityAt: BigInt(now - 5),
          runtimeBinding: {
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 600),
            authority: 'observed',
          },
        },
      },
      {
        ...claim,
        executionId: 'agex_stale',
        execution: {
          ...claim.execution,
          runtimeBinding: {
            runtimeStatus: 'exited',
            heartbeatAt: BigInt(now - 5),
            authority: 'projects',
          },
        },
      },
    ])
    const board = await executionBoard(tenantId, undefined, now)
    expect(board.claims).toEqual([
      expect.objectContaining({
        executionId: 'agex_holder',
        state: 'idle',
        ageSeconds: 600,
      }),
      expect.objectContaining({
        executionId: 'agex_active',
        state: 'running',
        ageSeconds: 600,
      }),
      expect.objectContaining({
        executionId: 'agex_stale',
        state: 'ended',
        ageSeconds: 600,
      }),
    ])
  })

  it('lists a Rex admission row with runtime, harness, model, block ref and memory', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_rex',
        label: 'rex-host',
        osFingerprint: 'fp_rex',
        sampledAt: BigInt(now - 10),
        lastHeartbeatAt: BigInt(now - 10),
        updatedAt: BigInt(now - 10),
        createdAt: 5000n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: [],
        snapshot: null,
        facts: null,
        draining: false,
        enrollments: [{ revokedAt: null }],
      },
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_rex',
        tenantId,
        runId: 'run_rex',
        parentExecutionId: 'agex_orch',
        issueId: 'iss_rex',
        taskId: 'agex_rex',
        briefId: 'brf_rex',
        spec: {},
        policy: {},
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        machineId: 'mch_rex',
        memoryMb: 1500,
        leaseId: 'lease_rex',
        leaseExpiresAt: BigInt(now + 300),
        attemptCount: 1,
        expiresAt: null,
        createdAt: BigInt(now - 125),
        updatedAt: BigInt(now - 5),
      },
    ])
    mocks.prisma.execution.findMany.mockImplementation(
      async (args: { where: { id?: { in?: string[] }; OR?: unknown } }) => {
        if (args.where.OR) return []
        if (args.where.id?.in) {
          if (args.where.id.in.includes('agex_orch')) return []
          expect(args.where.id.in).toEqual(['agex_rex'])
          return [
            {
              id: 'agex_rex',
              runId: 'run_rex',
              assignedIssueId: 'iss_rex',
              run: { issueId: 'iss_rex' },
              harnessKey: 'codex',
              rawModelIdentifier: 'gpt-6.2-sol',
              modelKey: null,
              runtimeBinding: {
                provider: 'rex',
                harness: 'codex',
                model: 'gpt-6.2-sol',
                threadRef: 'block:abcd-1234',
                machineId: 'mch_rex',
                runtimeStatus: 'running',
                metadata: { memoryMb: 1500 },
              },
            },
          ]
        }
        return [{ id: 'agex_rex', runId: 'run_rex', assignedIssueId: 'iss_rex', run: { issueId: 'iss_rex' } }]
      }
    )
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_rex', identifier: 'PROJ-1066', creatorActorId: null },
    ])

    const board = await executionBoard(tenantId, undefined, now)

    expect(board.machines[0]!.requests).toEqual([
      expect.objectContaining({
        key: 'agex_rex',
        executionId: 'agex_rex',
        state: 'running',
        issueIdentifier: 'PROJ-1066',
        harness: 'codex',
        model: 'gpt-6.2-sol',
        runtime: 'rex',
        blockRef: 'block:abcd-1234',
        memoryMb: 1500,
      }),
    ])
  })

  it.each([
    [
      'admits a request whose parent holds the Issue claim',
      'agex_parent',
      false,
      true,
    ],
    [
      'admits a request whose own execution holds the Issue claim',
      'agex_child',
      false,
      true,
    ],
    [
      'admits a joined request when an unrelated run holds the claim',
      'agex_unrelated',
      true,
      true,
    ],
    [
      'holds a request with ISSUE_CLAIMED when an unrelated run holds the claim and join is false',
      'agex_unrelated',
      false,
      false,
    ],
  ])('%s', async (_title, claimExecutionId, join, admitted) => {
    const waitingRow = {
      id: 'rdi_child',
      tenantId,
      runId: 'run_child',
      parentExecutionId: 'agex_parent',
      issueId: 'iss_1',
      taskId: 'agex_child',
      spec: { join },
      state: 'requested',
      memoryMb: 1500,
      attemptCount: 0,
      createdAt: BigInt(now - 30),
    }
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([waitingRow])
    if (!join) {
      mocks.tx.issueClaim.findMany.mockResolvedValueOnce([
        {
          issueId: 'iss_1',
          runId: 'run_other',
          executionId: claimExecutionId,
          harnessKey: 'codex',
          machineId: 'mch_other',
        },
      ])
    }
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 1 })

    await claimExecutionRequest(
      tenantId,
      'mch_1',
      {
        capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
        live: [],
        holds: [],
        keys: ['agex_child'],
      },
      now
    )

    if (join) {
      expect(mocks.tx.issueClaim.findMany).not.toHaveBeenCalled()
    }
    const expectedUpdate = admitted
      ? { state: 'reserved', reasonCode: null }
      : { state: 'blocked', reasonCode: 'ISSUE_CLAIMED' }
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'rdi_child' }),
        data: expect.objectContaining(expectedUpdate),
      })
    )
  })

  describe('claim enforcement switch (PROJ-1123)', () => {
    const originalEnforcement = process.env.ISSUE_CLAIMS_ENFORCEMENT
    afterEach(() => {
      if (originalEnforcement === undefined)
        delete process.env.ISSUE_CLAIMS_ENFORCEMENT
      else process.env.ISSUE_CLAIMS_ENFORCEMENT = originalEnforcement
    })

    it.each([
      ['off', 'off', { state: 'reserved', reasonCode: null }],
      ['on', 'on', { state: 'blocked', reasonCode: 'ISSUE_CLAIMED' }],
      ['unset', undefined, { state: 'blocked', reasonCode: 'ISSUE_CLAIMED' }],
    ])(
      'with enforcement %s, a request on an Issue another Run holds is handled accordingly',
      async (_title, value, expectedUpdate) => {
        if (value === undefined) delete process.env.ISSUE_CLAIMS_ENFORCEMENT
        else process.env.ISSUE_CLAIMS_ENFORCEMENT = value
        const waitingRow = {
          id: 'rdi_child',
          tenantId,
          runId: 'run_child',
          parentExecutionId: 'agex_parent',
          issueId: 'iss_1',
          taskId: 'agex_child',
          spec: { join: false },
          state: 'requested',
          memoryMb: 1500,
          attemptCount: 0,
          createdAt: BigInt(now - 30),
        }
        mocks.tx.runDispatchItem.findMany
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([waitingRow])
        mocks.tx.issueClaim.findMany.mockResolvedValue([
          {
            issueId: 'iss_1',
            runId: 'run_other',
            executionId: 'agex_unrelated',
            harnessKey: 'codex',
            machineId: 'mch_other',
          },
        ])
        mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 1 })

        await claimExecutionRequest(
          tenantId,
          'mch_1',
          {
            capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
            live: [],
            holds: [],
            keys: ['agex_child'],
          },
          now
        )

        expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ id: 'rdi_child' }),
            data: expect.objectContaining(expectedUpdate),
          })
        )
      }
    )
  })

  it('holds a request when daemon workers fill the slots without board reservations', async () => {
    const waitingRow = {
      id: 'rdi_child',
      tenantId,
      runId: 'run_child',
      parentExecutionId: 'agex_parent',
      issueId: 'iss_1',
      taskId: 'agex_child',
      spec: { join: true },
      state: 'requested',
      memoryMb: 1500,
      attemptCount: 0,
      createdAt: BigInt(now - 30),
    }
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([waitingRow])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 1 })

    const result = await claimExecutionRequest(
      tenantId,
      'mch_1',
      {
        capacity: { workers: 3, maxWorkers: 3, availableMb: 4000, pressure: 0 },
        live: [],
        holds: [],
        keys: ['agex_child'],
      },
      now
    )

    expect(result.claimed).toBeNull()
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'rdi_child' }),
        data: expect.objectContaining({
          state: 'queued',
          reasonCode: 'MACHINE_AT_CAPACITY',
          reasonDetail: '3 workers hold the machine\'s 3 slots',
        }),
      })
    )
  })

  it('uses a fixed number of gate queries for 20 dependent requests', async () => {
    const waiting = Array.from({ length: 20 }, (_, index) => ({
      id: `item_${index}`,
      tenantId,
      runId: 'run_child',
      parentExecutionId: 'agex_parent',
      issueId: `issue_${index}`,
      taskId: `execution_${index}`,
      spec: {
        after: ['finished_dependency'],
        repository: 'repo',
        branch: 'main',
        scopePaths: ['src'],
      },
      state: 'requested',
      memoryMb: 1500,
      attemptCount: 0,
      createdAt: BigInt(now - 30),
    }))
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(waiting)
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 1 })

    await claimExecutionRequest(
      tenantId,
      'mch_1',
      {
        capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
        live: [],
        holds: [],
      },
      now
    )

    // Previously each eligible row queried dependencies, execution, Issue
    // claims and scope claims separately (80 ORM calls for these fixtures).
    expect(mocks.tx.execution.findMany).toHaveBeenCalledTimes(2)
    expect(mocks.tx.issueClaim.findMany).toHaveBeenCalledTimes(1)
    const queuedWrites = mocks.tx.runDispatchItem.updateMany.mock.calls.filter(([arg]) => arg.data.reasonCode === 'MACHINE_AT_CAPACITY')
    expect(queuedWrites).toHaveLength(1)
    expect(queuedWrites[0]?.[0].where.id.in).toHaveLength(19)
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
    const onlineMachine = board.machines.find(
      (m) => m.machineId === 'mch_online'
    )!
    const offlineMachine = board.machines.find(
      (m) => m.machineId === 'mch_offline'
    )!

    expect(onlineMachine.online).toBe(true)
    expect(
      onlineMachine.requests.find((r) => r.key === 'agex_obs')
    ).toMatchObject({
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
    })
    expect(
      onlineMachine.requests.find((r) => r.key === 'agex_bind')
    ).toMatchObject({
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
    expect(
      offlineMachine.requests.find((r) => r.key === 'agex_off')
    ).toMatchObject({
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
        {
          id: 'rdi_other_live',
          taskId: 'agex_live',
          machineId: 'mch_a',
          state: 'running',
        },
        {
          id: 'rdi_other_off',
          taskId: 'agex_off',
          machineId: 'mch_off',
          state: 'running',
        },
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
    mocks.prisma.runDispatchItem.findUniqueOrThrow.mockResolvedValueOnce(
      createdRow
    )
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

  it('promotes a queued launch out of the waiting list when the daemon reports it live during claim', async () => {
    // 1st findMany: lapsedItems (empty)
    // 2nd findMany: holding + live waiting items on calling machine
    // 3rd findMany: holding on calling machine after reconciliation
    // 4th findMany: waitingRows on calling machine (empty now that it left the queue)
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'rdi_started',
          tenantId,
          runId: 'run_1',
          parentExecutionId: 'agex_orch',
          issueId: 'iss_246',
          taskId: 'agex_started',
          briefId: 'brf_1',
          spec: {},
          policy: {},
          state: 'queued',
          reasonCode: 'MACHINE_AT_CAPACITY',
          reasonDetail: "1 workers hold the machine's 1 slots",
          machineId: 'mch_1',
          memoryMb: 1500,
          leaseId: null,
          leaseExpiresAt: null,
          attemptCount: 0,
          expiresAt: BigInt(now - 10),
          createdAt: BigInt(now - 300),
          updatedAt: BigInt(now - 60),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])

    const res = await claimExecutionRequest(
      tenantId,
      'mch_1',
      {
        capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
        live: [{ key: 'agex_started', pid: 8888, startTime: '999' }],
        holds: [],
        keys: [],
      },
      now
    )

    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          taskId: { notIn: ['agex_started'] },
        }),
      })
    )
    expect(mocks.tx.runDispatchItem.update).toHaveBeenCalledWith({
      where: { id: 'rdi_started' },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: BigInt(now + RUNNING_LEASE_SECONDS),
        updatedAt: BigInt(now),
      },
    })
    expect(res.waiting).toEqual([])
  })

  it('shows a queued launch as running on the board once the daemon has started it', async () => {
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
        observedProcesses: [{ executionId: 'agex_started_obs', pid: 901 }],
        enrollments: [{ revokedAt: null }],
      },
    ])
    const baseItem = {
      tenantId,
      runId: 'run_1',
      parentExecutionId: 'agex_orch',
      issueId: 'iss_246',
      briefId: 'brf_1',
      spec: {},
      policy: {},
      machineId: 'mch_online',
      memoryMb: 1500,
      leaseId: null,
      leaseExpiresAt: null,
      attemptCount: 0,
      expiresAt: BigInt(now + 3600),
      createdAt: BigInt(now - 120),
      updatedAt: BigInt(now - 30),
    }
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        ...baseItem,
        id: 'rdi_obs',
        taskId: 'agex_started_obs',
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: 'full',
      },
      {
        ...baseItem,
        id: 'rdi_bind',
        taskId: 'agex_started_bind',
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: 'tight',
      },
      {
        ...baseItem,
        id: 'rdi_wait',
        taskId: 'agex_still_queued',
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: 'full',
      },
    ])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValueOnce([
      {
        executionId: 'agex_started_bind',
        machineId: 'mch_online',
        pid: 902,
        heartbeatAt: BigInt(now - 15),
        runtimeUpdatedAt: BigInt(now - 15),
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_246', identifier: 'PROJ-246' },
    ])

    const board = await executionBoard(tenantId, undefined, now)
    const requests = board.machines[0]!.requests

    expect(requests.find((r) => r.key === 'agex_started_obs')).toMatchObject({
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
    })
    expect(requests.find((r) => r.key === 'agex_started_bind')).toMatchObject({
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
    })
    expect(requests.find((r) => r.key === 'agex_still_queued')).toMatchObject({
      state: 'queued',
      reasonCode: 'MACHINE_AT_CAPACITY',
      reasonDetail: 'full',
    })
  })

  it('lists live top-level orchestrators per machine with Issue and deduplicated running worker count', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_hz_old',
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
        observedProcesses: [{ executionId: 'agex_w1', pid: 501 }],
        enrollments: [{ revokedAt: null }],
      },
      {
        id: 'mch_foxy',
        label: 'foxy-boxy',
        osFingerprint: 'fp_foxy',
        sampledAt: BigInt(now - 20),
        lastHeartbeatAt: BigInt(now - 20),
        updatedAt: BigInt(now - 20),
        createdAt: 1000n,
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: null,
        enrollments: [{ revokedAt: null }],
      },
      {
        id: 'mch_private',
        label: 'secret-laptop',
        osFingerprint: 'fp_priv',
        sampledAt: BigInt(now - 5),
        lastHeartbeatAt: BigInt(now - 5),
        updatedAt: BigInt(now - 5),
        createdAt: 1000n,
        ownerUserId: 'usr_other',
        visibility: 'private',
        observedProcesses: [{ executionId: 'agex_orch_private', pid: 777 }],
        enrollments: [{ revokedAt: null }],
      },
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_w1',
        tenantId,
        runId: 'run_246',
        parentExecutionId: 'agex_orch_1',
        issueId: 'iss_246',
        taskId: 'agex_w1',
        briefId: 'brf_1',
        spec: {},
        policy: {},
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        machineId: 'mch_hz_live',
        memoryMb: 1500,
        leaseId: 'lease_1',
        leaseExpiresAt: BigInt(now + 300),
        attemptCount: 1,
        expiresAt: null,
        createdAt: BigInt(now - 100),
        updatedAt: BigInt(now - 20),
      },
      {
        id: 'rdi_w2',
        tenantId,
        runId: 'run_246',
        parentExecutionId: 'agex_orch_1',
        issueId: 'iss_246',
        taskId: 'agex_w2',
        briefId: 'brf_2',
        spec: {},
        policy: {},
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: 'full',
        machineId: 'mch_hz_live',
        memoryMb: 1500,
        leaseId: null,
        leaseExpiresAt: null,
        attemptCount: 0,
        expiresAt: BigInt(now + 3600),
        createdAt: BigInt(now - 50),
        updatedAt: BigInt(now - 10),
      },
    ])
    // 1st execution.findMany: serialize(requests)
    // 2nd execution.findMany: orchestrators
    // 3rd execution.findMany: childExecutions
    mocks.prisma.execution.findMany
      .mockResolvedValueOnce([
        {
          id: 'agex_w1',
          runId: 'run_246',
          assignedIssueId: 'iss_246',
          run: { issueId: 'iss_246' },
        },
        {
          id: 'agex_w2',
          runId: 'run_246',
          assignedIssueId: 'iss_246',
          run: { issueId: 'iss_246' },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'agex_orch_1',
          runId: 'run_246',
          assignedIssueId: 'iss_246',
          harnessKey: 'claude-code',
          sessionTitle: 'Fix fleet board',
          startedAt: BigInt(now - 600),
          createdAt: BigInt(now - 600),
          lastServerActivityAt: BigInt(now - 30),
          lastSessionUpdateAt: BigInt(now - 30),
          assignedIssue: { id: 'iss_246', identifier: 'PROJ-246' },
          run: {
            issueId: 'iss_246',
            issue: { id: 'iss_246', identifier: 'PROJ-246' },
          },
          runtimeBinding: {
            machineId: 'mch_hz_old',
            pid: 400,
            harness: 'claude-code',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 20),
            runtimeUpdatedAt: BigInt(now - 20),
          },
        },
        {
          id: 'agex_orch_2',
          runId: 'run_247',
          assignedIssueId: null,
          harnessKey: 'codex',
          sessionTitle: 'Queue hold reason',
          startedAt: BigInt(now - 120),
          createdAt: BigInt(now - 120),
          lastServerActivityAt: BigInt(now - 40),
          lastSessionUpdateAt: BigInt(now - 40),
          assignedIssue: null,
          run: {
            issueId: 'iss_247',
            issue: { id: 'iss_247', identifier: 'PROJ-247' },
          },
          runtimeBinding: null,
        },
        {
          id: 'agex_nested',
          parentExecutionId: 'agex_orch_1',
          runId: 'run_246',
          assignedIssueId: null,
          harnessKey: 'codex',
          sessionTitle: null,
          startedAt: BigInt(now - 30),
          createdAt: BigInt(now - 30),
          lastServerActivityAt: BigInt(now - 5),
          run: {
            issueId: 'iss_246',
            issue: { id: 'iss_246', identifier: 'PROJ-246' },
          },
          runtimeBinding: {
            machineId: 'mch_hz_live',
            pid: 406,
            harness: 'codex',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 5),
          },
        },
        {
          id: 'agex_orch_stale',
          runId: 'run_old',
          assignedIssueId: 'iss_old',
          harnessKey: 'codex',
          sessionTitle: 'Stale session',
          startedAt: BigInt(now - 7200),
          createdAt: BigInt(now - 7200),
          lastServerActivityAt: BigInt(now - 7200),
          lastSessionUpdateAt: BigInt(now - 7200),
          assignedIssue: { id: 'iss_old', identifier: 'PROJ-100' },
          run: {
            issueId: 'iss_old',
            issue: { id: 'iss_old', identifier: 'PROJ-100' },
          },
          runtimeBinding: {
            machineId: 'mch_hz_live',
            pid: 499,
            harness: 'codex',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 7200),
            runtimeUpdatedAt: BigInt(now - 7200),
          },
        },
        {
          id: 'agex_orch_private',
          runId: 'run_priv',
          assignedIssueId: 'iss_priv',
          harnessKey: 'claude-code',
          sessionTitle: 'Private session',
          startedAt: BigInt(now - 60),
          createdAt: BigInt(now - 60),
          lastServerActivityAt: BigInt(now - 10),
          lastSessionUpdateAt: BigInt(now - 10),
          assignedIssue: { id: 'iss_priv', identifier: 'PRIV-1' },
          run: {
            issueId: 'iss_priv',
            issue: { id: 'iss_priv', identifier: 'PRIV-1' },
          },
          runtimeBinding: {
            machineId: 'mch_private',
            pid: 777,
            harness: 'claude-code',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 10),
            runtimeUpdatedAt: BigInt(now - 10),
          },
        },
      ])
      .mockResolvedValueOnce([
        // Already represented by board request rdi_w1 (must not double count)
        {
          id: 'agex_w1',
          parentExecutionId: 'agex_orch_1',
          startedAt: BigInt(now - 90),
          createdAt: BigInt(now - 100),
          lastServerActivityAt: BigInt(now - 10),
          lastSessionUpdateAt: BigInt(now - 10),
          runtimeBinding: null,
        },
        // Queued on board rdi_w2 (must not count as running)
        {
          id: 'agex_w2',
          parentExecutionId: 'agex_orch_1',
          startedAt: BigInt(now - 40),
          createdAt: BigInt(now - 50),
          lastServerActivityAt: BigInt(now - 10),
          lastSessionUpdateAt: BigInt(now - 10),
          runtimeBinding: null,
        },
        // Live child worker without a dispatch item (must count)
        {
          id: 'agex_sub1',
          parentExecutionId: 'agex_orch_1',
          startedAt: BigInt(now - 60),
          createdAt: BigInt(now - 60),
          lastServerActivityAt: BigInt(now - 5),
          lastSessionUpdateAt: BigInt(now - 5),
          runtimeBinding: {
            machineId: 'mch_hz_live',
            pid: 505,
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 5),
            runtimeUpdatedAt: BigInt(now - 5),
          },
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'agex_w1',
          harnessKey: 'claude-code',
          rawModelIdentifier: 'original-model',
          runtimeBinding: { harness: 'codex', model: 'gpt-6.2-sol' },
        },
        {
          id: 'agex_w2',
          harnessKey: 'claude-code',
          rawModelIdentifier: 'sonnet',
          runtimeBinding: null,
        },
      ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_246', identifier: 'PROJ-246' },
    ])
    mocks.prisma.issueClaim.findMany.mockResolvedValueOnce([
      {
        executionId: 'agex_orch_2',
        machineId: 'mch_foxy',
        lastHeartbeatAt: BigInt(now - 20),
      },
    ])

    const board = await executionBoard(tenantId, { userId: 'usr_a' }, now)
    expect(mocks.prisma.execution.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ parentExecutionId: null }, { role: 'orchestrator' }],
        }),
        select: expect.objectContaining({ parentExecutionId: true }),
      })
    )
    expect(board.machines.map((m) => m.machineId)).toEqual([
      'mch_foxy',
      'mch_hz_live',
      'mch_private',
    ])
    // Another member's private machine shows a count and nothing else.
    expect(board.machines.find((m) => m.machineId === 'mch_private')).toEqual({
      machineId: 'mch_private',
      label: 'Private machine',
      private: true,
      runningCount: 1,
      online: expect.any(Boolean),
      requests: [],
    })
    expect(typeof board.generatedAt).toBe('string')

    const hz = board.machines.find((m) => m.machineId === 'mch_hz_live')!
    expect(hz.orchestrators).toEqual([
      {
        executionId: 'agex_orch_1',
        runId: 'run_246',
        issueId: 'iss_246',
        issueIdentifier: 'PROJ-246',
        harness: 'claude-code',
        title: 'Fix fleet board',
        runningWorkers: 2,
        ageSeconds: 600,
        ownerUserId: null,
        ownerName: null,
      },
      expect.objectContaining({
        executionId: 'agex_nested',
        parentExecutionId: 'agex_orch_1',
      }),
    ])
    expect(hz.requests).toMatchObject([
      {
        key: 'agex_w1',
        orchestratorId: 'agex_orch_1',
        harness: 'codex',
        model: 'gpt-6.2-sol',
      },
      {
        key: 'agex_w2',
        orchestratorId: 'agex_orch_1',
        harness: 'claude-code',
        model: 'sonnet',
      },
    ])

    const foxy = board.machines.find((m) => m.machineId === 'mch_foxy')!
    expect(foxy.orchestrators).toEqual([
      {
        executionId: 'agex_orch_2',
        runId: 'run_247',
        issueId: 'iss_247',
        issueIdentifier: 'PROJ-247',
        harness: 'codex',
        title: 'Queue hold reason',
        runningWorkers: 0,
        ageSeconds: 120,
        ownerUserId: null,
        ownerName: null,
      },
    ])
  })

  it('does not count workers that ended on quota during launch as running (PROJ-299)', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_hz',
        label: 'hz-main',
        osFingerprint: 'fp_hz',
        sampledAt: BigInt(now - 10),
        lastHeartbeatAt: BigInt(now - 10),
        updatedAt: BigInt(now - 10),
        createdAt: 1000n,
        ownerUserId: null,
        visibility: 'organization',
        // A stale process list still names both ended workers.
        observedProcesses: [
          { executionId: 'agex_q1', pid: 601 },
          { executionId: 'agex_q2', pid: 602 },
        ],
        enrollments: [{ revokedAt: null }],
      },
    ])
    const request = (id: string, task: string) => ({
      id,
      tenantId,
      runId: 'run_299',
      parentExecutionId: 'agex_orch_q',
      issueId: 'iss_299',
      taskId: task,
      briefId: 'brf_q',
      spec: {},
      policy: {},
      state: 'running',
      reasonCode: null,
      reasonDetail: null,
      machineId: 'mch_hz',
      memoryMb: 1500,
      leaseId: `lease_${id}`,
      leaseExpiresAt: BigInt(now + 300),
      attemptCount: 1,
      expiresAt: null,
      createdAt: BigInt(now - 100),
      updatedAt: BigInt(now - 20),
    })
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      request('rdi_q1', 'agex_q1'),
      request('rdi_q2', 'agex_q2'),
    ])
    // First lookup: live bindings. Second: bindings the daemon reported ended.
    mocks.prisma.executionRuntimeBinding.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { executionId: 'agex_q1' },
        { executionId: 'agex_q2' },
      ])
    // No requests remain to serialize, so the first lookup is the orchestrators.
    mocks.prisma.execution.findMany
      .mockResolvedValueOnce([
        {
          id: 'agex_orch_q',
          runId: 'run_299',
          assignedIssueId: 'iss_299',
          harnessKey: 'claude-code',
          sessionTitle: 'Launch two workers',
          startedAt: BigInt(now - 300),
          createdAt: BigInt(now - 300),
          lastServerActivityAt: BigInt(now - 10),
          lastSessionUpdateAt: BigInt(now - 10),
          assignedIssue: { id: 'iss_299', identifier: 'PROJ-299' },
          run: {
            issueId: 'iss_299',
            issue: { id: 'iss_299', identifier: 'PROJ-299' },
          },
          runtimeBinding: {
            machineId: 'mch_hz',
            pid: 400,
            harness: 'claude-code',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 5),
            runtimeUpdatedAt: BigInt(now - 5),
          },
        },
      ])
      .mockResolvedValueOnce(
        ['agex_q1', 'agex_q2'].map((id, index) => ({
          id,
          parentExecutionId: 'agex_orch_q',
          startedAt: BigInt(now - 90),
          createdAt: BigInt(now - 100),
          lastServerActivityAt: BigInt(now - 10),
          lastSessionUpdateAt: BigInt(now - 10),
          runtimeBinding: {
            machineId: 'mch_hz',
            pid: 601 + index,
            runtimeStatus: 'startup_failed',
            heartbeatAt: BigInt(now - 15),
            runtimeUpdatedAt: BigInt(now - 15),
          },
        }))
      )
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_299', identifier: 'PROJ-299' },
    ])

    const board = await executionBoard(tenantId, { userId: 'usr_a' }, now)
    const hz = board.machines.find((m) => m.machineId === 'mch_hz')!
    expect(hz.orchestrators).toHaveLength(1)
    expect(hz.orchestrators![0]!.runningWorkers).toBe(0)
    expect(hz.requests).toEqual([])
  })

  it('hides the standing no-Issue bucket identifier on the fleet board for orchestrators and requests', async () => {
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_hz',
        label: 'hz-main',
        osFingerprint: 'fp_hz',
        sampledAt: BigInt(now - 10),
        lastHeartbeatAt: BigInt(now - 10),
        updatedAt: BigInt(now - 10),
        createdAt: BigInt(now - 1000),
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: [{ pid: 101, executionId: 'agex_orch_bucket' }],
        enrollments: [{ revokedAt: null }],
      },
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_bucket',
        tenantId,
        runId: 'run_inv235',
        parentExecutionId: 'agex_orch_bucket',
        issueId: 'iss_inv235',
        taskId: 'agex_worker_bucket',
        briefId: 'brf_bucket',
        spec: {},
        policy: {},
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        machineId: 'mch_hz',
        memoryMb: 1500,
        leaseId: 'lease_b',
        leaseExpiresAt: BigInt(now + 60),
        attemptCount: 1,
        expiresAt: null,
        createdAt: BigInt(now - 60),
        updatedAt: BigInt(now - 5),
      },
    ])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValueOnce([])
    mocks.prisma.execution.findMany
      .mockResolvedValueOnce([
        {
          id: 'agex_worker_bucket',
          runId: 'run_inv235',
          assignedIssueId: null,
          run: { issueId: 'iss_inv235' },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'agex_orch_bucket',
          runId: 'run_inv235',
          assignedIssueId: null,
          harnessKey: 'claude-code',
          sessionTitle: 'Claude Code session',
          startedAt: BigInt(now - 60),
          createdAt: BigInt(now - 60),
          lastServerActivityAt: BigInt(now - 5),
          lastSessionUpdateAt: null,
          assignedIssue: null,
          run: {
            issueId: 'iss_inv235',
            issue: {
              id: 'iss_inv235',
              identifier: 'INV-235',
              creatorActorId: 'agent-sessions:standing',
            },
          },
          runtimeBinding: {
            machineId: 'mch_hz',
            pid: 101,
            harness: 'claude-code',
            runtimeStatus: 'running',
            heartbeatAt: BigInt(now - 5),
            runtimeUpdatedAt: BigInt(now - 5),
          },
        },
      ])
      .mockResolvedValueOnce([])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      {
        id: 'iss_inv235',
        identifier: 'INV-235',
        creatorActorId: 'agent-sessions:standing',
      },
    ])

    const board = await executionBoard(tenantId, { userId: 'usr_a' }, now)
    expect(board.machines[0]!.orchestrators).toEqual([
      expect.objectContaining({
        executionId: 'agex_orch_bucket',
        issueIdentifier: null,
      }),
    ])
    expect(board.machines[0]!.requests).toEqual([
      expect.objectContaining({
        key: 'agex_worker_bucket',
        issueIdentifier: null,
      }),
    ])
  })

  it('shows observed process memory without holding launches at low memory', async () => {
    const mb = 1024 * 1024
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      {
        id: 'mch_hz',
        label: 'hz-main',
        osFingerprint: 'fp-hz',
        sampledAt: BigInt(now - 5),
        lastHeartbeatAt: BigInt(now - 5),
        updatedAt: BigInt(now - 5),
        createdAt: BigInt(now - 500),
        ownerUserId: null,
        visibility: 'organization',
        observedProcesses: [
          // Managed worker already in requests -> must NOT be duplicated in observedProcesses
          {
            pid: 100,
            startTime: '100',
            harness: 'agy',
            cwd: '/root/wt/w1',
            rssBytes: 500 * mb,
            startedAt: now - 120,
            account: '~/.gemini',
            executionId: 'agex_worker',
            protected: false,
            protectedReason: null,
          },
          // Interactive claude + MCP started outside eight76 -> must appear with memory
          {
            pid: 200,
            startTime: '200',
            harness: 'claude',
            cwd: '/root/projects/876',
            rssBytes: 420 * mb,
            startedAt: now - 600,
            account: '~/.claude',
            executionId: null,
            protected: true,
            protectedReason: 'attached terminal session',
          },
          // Standalone MCP server -> must appear with memory
          {
            pid: 300,
            startTime: '300',
            harness: 'mcp',
            cwd: '/root/projects/876',
            rssBytes: 180 * mb,
            startedAt: now - 300,
            account: null,
            executionId: null,
            protected: false,
            protectedReason: null,
          },
        ],
        enrollments: [{ revokedAt: null }],
      },
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_w1',
        tenantId,
        runId: 'run_1',
        parentExecutionId: 'agex_orch',
        issueId: 'iss_1',
        taskId: 'agex_worker',
        briefId: 'brf_1',
        spec: {},
        policy: {},
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        machineId: 'mch_hz',
        memoryMb: 1500,
        leaseId: 'lease_1',
        leaseExpiresAt: BigInt(now + 300),
        attemptCount: 1,
        expiresAt: BigInt(now + 3000),
        createdAt: BigInt(now - 120),
        updatedAt: BigInt(now - 10),
      },
    ])
    mocks.prisma.executionRuntimeBinding.findMany.mockResolvedValueOnce([])
    mocks.prisma.execution.findMany
      .mockResolvedValueOnce([
        {
          id: 'agex_worker',
          assignedIssueId: 'iss_1',
          run: { issueId: 'iss_1' },
        },
      ])
      .mockResolvedValueOnce([])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_1', identifier: 'PROJ-256' },
    ])

    const board = await executionBoard(tenantId, undefined, now)
    expect(board.machines).toHaveLength(1)
    expect(board.machines[0]!.observedProcesses).toEqual([
      {
        pid: 200,
        harness: 'claude',
        cwd: '/root/projects/876',
        memoryMb: 420,
        ageSeconds: 600,
        executionId: null,
        protected: true,
        protectedReason: 'attached terminal session',
      },
      {
        pid: 300,
        harness: 'mcp',
        cwd: '/root/projects/876',
        memoryMb: 180,
        ageSeconds: 300,
        executionId: null,
        protected: false,
        protectedReason: null,
      },
    ])

    const waitingRow = {
      id: 'rdi_wait',
      tenantId,
      runId: 'run_2',
      parentExecutionId: 'agex_orch_2',
      issueId: 'iss_2',
      taskId: 'agex_wait',
      briefId: 'brf_2',
      spec: { after: [], join: true, routes: [], scopePaths: [] },
      policy: {},
      state: 'requested',
      reasonCode: null,
      reasonDetail: null,
      machineId: 'mch_hz',
      memoryMb: 1500,
      leaseId: null,
      leaseExpiresAt: null,
      attemptCount: 0,
      expiresAt: BigInt(now + 3000),
      createdAt: BigInt(now - 30),
      updatedAt: BigInt(now - 30),
    }
    mocks.tx.runDispatchItem.findMany
      .mockResolvedValueOnce([]) // lapsedItems
      .mockResolvedValueOnce([]) // reconcile holding
      .mockResolvedValueOnce([]) // holding
      .mockResolvedValueOnce([waitingRow]) // waitingRows
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 1 })
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      { ...waitingRow, state: 'reserved' },
    ])
    mocks.prisma.execution.findMany.mockResolvedValueOnce([
      { id: 'agex_wait', assignedIssueId: 'iss_2', run: { issueId: 'iss_2' } },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_2', identifier: 'PROJ-257' },
    ])

    const claim = await claimExecutionRequest(
      tenantId,
      'mch_hz',
      {
        capacity: {
          maxWorkers: 2,
          availableMb: 0,
          pressure: 90,
          observedMemoryMb: 600,
        },
        live: [{ key: 'agex_managed', pid: 100 }],
        holds: [],
        keys: ['agex_wait'],
      },
      now
    )

    expect(claim.claimed).toMatchObject({ key: 'agex_wait', state: 'reserved' })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'rdi_wait' }),
        data: expect.objectContaining({ state: 'reserved', reasonCode: null }),
      })
    )
  })

  it('shows every member on the board with owners and claims, and redacts another member private machine', async () => {
    const machine = (over: Record<string, unknown>) => ({
      osFingerprint: null,
      sampledAt: BigInt(now - 10),
      lastHeartbeatAt: BigInt(now - 10),
      updatedAt: BigInt(now - 10),
      createdAt: BigInt(now - 1000),
      observedProcesses: [],
      snapshot: {
        sampledAt: now - 10,
        availableMemoryBytes: 4096 * 1024 * 1024,
        memoryPressure: 0,
        workerHeadroom: { workers: 1, maxWorkers: 3 },
      },
      facts: { cpuCount: 8, totalMemoryBytes: 16384 * 1024 * 1024 },
      draining: false,
      enrollments: [{ revokedAt: null }],
      ...over,
    })
    mocks.prisma.machine.findMany.mockResolvedValueOnce([
      machine({
        id: 'mch_shared',
        label: 'hz-main',
        ownerUserId: 'usr_a',
        visibility: 'organization',
      }),
      machine({
        id: 'mch_bob_private',
        label: 'bob-laptop',
        ownerUserId: 'usr_b',
        visibility: 'private',
        observedProcesses: [{ pid: 9, executionId: null, harness: 'claude' }],
      }),
      machine({
        id: 'mch_unsampled',
        label: 'unsampled',
        ownerUserId: 'usr_a',
        visibility: 'organization',
        snapshot: null,
      }),
    ])
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      {
        id: 'rdi_bob',
        tenantId,
        runId: 'run_bob',
        parentExecutionId: 'agex_orch_bob',
        issueId: 'iss_bob',
        taskId: 'agex_worker_bob',
        briefId: 'brf_bob',
        spec: { accountRef: 'a'.repeat(64) },
        policy: {},
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: null,
        machineId: 'mch_shared',
        memoryMb: 1500,
        leaseId: 'lease_secret',
        leaseExpiresAt: null,
        attemptCount: 2,
        expiresAt: null,
        createdAt: BigInt(now - 60),
        updatedAt: BigInt(now - 5),
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValue([
      { id: 'iss_bob', identifier: 'PROJ-300', creatorActorId: 'usr_b' },
    ])
    mocks.prisma.issueClaim.findMany.mockResolvedValue([
      {
        executionId: 'agex_orch_bob',
        ownerUserId: 'usr_b',
        ownerName: 'Bob',
        startedAt: BigInt(now - 600),
        lastHeartbeatAt: BigInt(now - 5),
        issue: { identifier: 'PROJ-300', creatorActorId: 'usr_b' },
        execution: {
          startedAt: BigInt(now - 600),
          createdAt: BigInt(now - 600),
          lastServerActivityAt: BigInt(now - 5),
          run: { status: 'implementing' },
          runtimeBinding: null,
        },
      },
    ])
    mocks.prisma.execution.findMany.mockImplementation(
      async (args: { where: { OR?: unknown; id?: unknown } }) => {
        if (args.where.OR)
          return [
            {
              id: 'agex_orch_bob',
              runId: 'run_bob',
              assignedIssueId: 'iss_bob',
              harnessKey: 'codex',
              sessionTitle: null,
              startedAt: BigInt(now - 600),
              createdAt: BigInt(now - 600),
              lastServerActivityAt: BigInt(now - 5),
              lastSessionUpdateAt: null,
              assignedIssue: {
                id: 'iss_bob',
                identifier: 'PROJ-300',
                creatorActorId: 'usr_b',
              },
              run: {
                issueId: 'iss_bob',
                createdByUserId: 'usr_b',
                issue: null,
              },
              runtimeBinding: {
                machineId: 'mch_shared',
                pid: 5,
                harness: 'codex',
                runtimeStatus: 'running',
                heartbeatAt: BigInt(now - 5),
                runtimeUpdatedAt: BigInt(now - 5),
              },
            },
          ]
        if (args.where.id)
          return [
            {
              id: 'agex_worker_bob',
              runId: 'run_bob',
              assignedIssueId: 'iss_bob',
              run: { issueId: 'iss_bob' },
            },
          ]
        return []
      }
    )

    const board = await executionBoard(
      tenantId,
      { userId: 'usr_a', organizationId: 'org_1' },
      now
    )
    expect(board.generatedAt).toBe(new Date(now * 1000).toISOString())
    expect(board.claims).toEqual([
      {
        issueIdentifier: 'PROJ-300',
        executionId: 'agex_orch_bob',
        ownerUserId: 'usr_b',
        ownerName: 'Bob',
        state: 'running',
        ageSeconds: 600,
        claimedAt: now - 600,
        expiresAt: null,
      },
    ])
    const shared = board.machines.find((m) => m.machineId === 'mch_shared')!
    expect(shared).toMatchObject({
      freeMemoryMb: 4096,
      slotsFree: 2,
      workerHeadroom: { workers: 1, maxWorkers: 3 },
      memorySampledAt: now - 10,
      acceptingWork: true,
    })
    expect(board.machines.find((m) => m.machineId === 'mch_unsampled')).toMatchObject({
      freeMemoryMb: null,
      memorySampledAt: null,
      slotsFree: null,
      workerHeadroom: null,
    })
    expect(shared.orchestrators).toEqual([
      expect.objectContaining({
        executionId: 'agex_orch_bob',
        ownerUserId: 'usr_b',
        ownerName: 'Bob',
      }),
    ])
    expect(shared.requests).toHaveLength(1)
    expect(shared.requests[0]).toMatchObject({
      accountRef: 'a'.repeat(12),
      ownerUserId: 'usr_b',
      ownerName: 'Bob',
    })
    expect(shared.requests[0]).not.toHaveProperty('leaseId')
    expect(shared.requests[0]).not.toHaveProperty('attemptNumber')
    expect(
      board.machines.find((m) => m.machineId === 'mch_bob_private')
    ).toEqual({
      machineId: 'mch_bob_private',
      label: 'Private machine',
      private: true,
      runningCount: 0,
      online: true,
      requests: [],
    })
  })

  it('lists only the viewer own open execution requests in personal queue mode when two owners have requests', async () => {
    const aliceItem = {
      id: 'rdi_alice',
      tenantId,
      runId: 'run_alice',
      parentExecutionId: 'agex_orch_alice',
      issueId: 'iss_alice',
      taskId: 'agex_worker_alice',
      briefId: 'brf_alice',
      spec: { accountRef: 'acct_alice' },
      policy: {},
      state: 'queued',
      reasonCode: 'MACHINE_AT_CAPACITY',
      reasonDetail: '2 of 2 slots busy',
      machineId: 'mch_shared',
      memoryMb: 1500,
      leaseId: null,
      leaseExpiresAt: null,
      attemptCount: 0,
      expiresAt: BigInt(now + 600),
      createdAt: BigInt(now - 30),
      updatedAt: BigInt(now - 5),
      run: { createdByUserId: 'usr_alice' },
    }
    const bobItem = {
      ...aliceItem,
      id: 'rdi_bob',
      runId: 'run_bob',
      parentExecutionId: 'agex_orch_bob',
      issueId: 'iss_bob',
      taskId: 'agex_worker_bob',
      briefId: 'brf_bob',
      spec: { accountRef: 'acct_bob' },
      run: { createdByUserId: 'usr_bob' },
    }
    const unownedItem = {
      ...aliceItem,
      id: 'rdi_unowned',
      runId: 'run_unowned',
      parentExecutionId: 'agex_orch_unowned',
      issueId: 'iss_unowned',
      taskId: 'agex_worker_unowned',
      briefId: 'brf_unowned',
      spec: {},
      run: { createdByUserId: null },
    }

    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      aliceItem,
      bobItem,
      unownedItem,
    ])
    mocks.prisma.execution.findMany.mockResolvedValueOnce([
      {
        id: 'agex_worker_alice',
        runId: 'run_alice',
        assignedIssueId: 'iss_alice',
        run: { issueId: 'iss_alice' },
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_alice', identifier: 'PROJ-296', creatorActorId: 'usr_alice' },
    ])

    const aliceQueue = await listExecutionRequests(
      tenantId,
      { userId: 'usr_alice', organizationId: 'org_1' },
      now
    )
    expect(mocks.prisma.runDispatchItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          run: { createdByUserId: 'usr_alice' },
        }),
      })
    )
    expect(aliceQueue.map((item) => item.key)).toEqual(['agex_worker_alice'])
    expect(aliceQueue[0]).toMatchObject({
      key: 'agex_worker_alice',
      runId: 'run_alice',
      issueIdentifier: 'PROJ-296',
    })

    // Bob sees only Bob's request.
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      aliceItem,
      bobItem,
      unownedItem,
    ])
    mocks.prisma.execution.findMany.mockResolvedValueOnce([
      {
        id: 'agex_worker_bob',
        runId: 'run_bob',
        assignedIssueId: 'iss_bob',
        run: { issueId: 'iss_bob' },
      },
    ])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([
      { id: 'iss_bob', identifier: 'PROJ-297', creatorActorId: 'usr_bob' },
    ])

    const bobQueue = await listExecutionRequests(
      tenantId,
      { userId: 'usr_bob', organizationId: 'org_1' },
      now
    )
    expect(bobQueue.map((item) => item.key)).toEqual(['agex_worker_bob'])

    // A service credential sees every open request in the tenant.
    mocks.prisma.runDispatchItem.findMany.mockResolvedValueOnce([
      aliceItem,
      bobItem,
      unownedItem,
    ])
    mocks.prisma.execution.findMany.mockResolvedValueOnce([])
    mocks.prisma.issue.findMany.mockResolvedValueOnce([])

    const serviceQueue = await listExecutionRequests(
      tenantId,
      { userId: null },
      now
    )
    expect(serviceQueue.map((item) => item.key)).toEqual([
      'agex_worker_alice',
      'agex_worker_bob',
      'agex_worker_unowned',
    ])
  })
})
