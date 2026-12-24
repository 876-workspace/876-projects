import { beforeEach, describe, expect, it, vi } from 'vitest'
const { tx, database } = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    execution: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    executionRuntimeBinding: { findMany: vi.fn(), updateMany: vi.fn() },
    delegationAccessRequest: { updateMany: vi.fn() },
    workHandoffItem: { updateMany: vi.fn() },
    machine: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    machineEnrollment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    runDispatchItem: { findMany: vi.fn(), updateMany: vi.fn() },
    runDispatchAttempt: { updateMany: vi.fn() },
    accountCollectionLease: { deleteMany: vi.fn() },
  }
  return {
    tx,
    database: {
      machine: tx.machine,
      account: { findMany: vi.fn(), findUnique: vi.fn() },
      $transaction: vi.fn(async (run: (client: typeof tx) => unknown) =>
        run(tx)
      ),
    },
  }
})
vi.mock('../../../db/index.js', () => ({ prisma: database }))
import {
  enrollMachine,
  listMachineIdentities,
  listMachines,
  retireMachine,
  recordMachineHeartbeat,
} from '../delivery.machine-repository.js'

import {
  listAccounts,
  findAccountByRef,
} from '../delivery.accounts-repository.js'

const facts = {
  os: 'linux',
  arch: 'x64',
  kernel: '6.8',
  cpuModel: 'CPU',
  cpuCount: 4,
  totalMemoryBytes: 8000,
  diskTotalBytes: 10000,
  diskFreeBytes: 5000,
  osFingerprint: 'a'.repeat(64),
}
const input = {
  tenantId: 'tenant',
  enrollment: { machineId: 'machine', label: 'worker-1', facts },
  tokenHash: 'hash-only',
  presentedHash: 'presented-hash',
  credentialId: 'credential',
  ownerUserId: null,
  now: 1000n,
}
beforeEach(() => {
  vi.clearAllMocks()
  tx.machine.findUnique.mockResolvedValue(null)
  tx.machine.findMany.mockResolvedValue([])
  tx.machineEnrollment.findFirst.mockResolvedValue(null)
  tx.machineEnrollment.updateMany.mockResolvedValue({ count: 0 })
  tx.execution.findFirst.mockResolvedValue({ id: 'candidate' })
  tx.execution.findMany.mockResolvedValue([])
  tx.executionRuntimeBinding.findMany.mockResolvedValue([])
  tx.runDispatchItem.findMany.mockResolvedValue([])
  tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
  tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
})

describe('delivery.machine repository', () => {
  it('retires a machine by label and revokes its credentials without deleting history', async () => {
    tx.machine.findMany.mockResolvedValueOnce([{ id: 'machine' }])
    expect(await retireMachine('tenant', 'worker-1', 1000n)).toBe('retired')
    expect(tx.machine.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', id: 'machine', retiredAt: null },
      data: { retiredAt: 1000n, draining: true, updatedAt: 1000n },
    })
    expect(tx.machineEnrollment.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', machineId: 'machine', revokedAt: null },
      data: { revokedAt: 1000n },
    })
    expect(tx.runDispatchItem.updateMany).not.toHaveBeenCalled()
  })

  it('refuses ambiguous retirement targets', async () => {
    tx.machine.findMany.mockResolvedValueOnce([
      { id: 'first' },
      { id: 'second' },
    ])
    expect(await retireMachine('tenant', 'worker-1', 1000n)).toBe('ambiguous')
    expect(tx.machine.updateMany).not.toHaveBeenCalled()
  })

  it('excludes retired machine installs from account reads', async () => {
    await listAccounts('tenant')
    await findAccountByRef('tenant', 'account')
    for (const query of [
      database.account.findMany,
      database.account.findUnique,
    ]) {
      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({
          include: {
            instances: {
              where: { machine: { retiredAt: null } },
              orderBy: { createdAt: 'asc' },
            },
          },
        })
      )
    }
  })

  it('excludes retired machines from fleet listings and rejects fresh heartbeats and enrollment', async () => {
    await listMachines('tenant')
    expect(tx.machine.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant', retiredAt: null },
      })
    )
    tx.machine.findUnique.mockResolvedValue({ retiredAt: 999n })
    expect(await enrollMachine(input)).toBe('retired')
    expect(
      await recordMachineHeartbeat('tenant', 'machine', {}, 1000n)
    ).toBeNull()
    expect(tx.machine.upsert).not.toHaveBeenCalled()
    expect(tx.machine.update).not.toHaveBeenCalled()
  })

  it('reads machine identities without heartbeat facts or retired machines', async () => {
    await listMachineIdentities('tenant')
    const query = tx.machine.findMany.mock.calls[0]?.[0]
    expect(query.where).toEqual({ tenantId: 'tenant', retiredAt: null })
    expect(query.select).toMatchObject({
      id: true,
      ownerUserId: true,
      visibility: true,
    })
    expect(query.select).not.toHaveProperty('observedProcesses')
    expect(query.select).not.toHaveProperty('harnessInstallations')
  })

  it('coalesces an empty heartbeat while the previous sample is fresh', async () => {
    const machine = {
      lastHeartbeatAt: 9995n,
      sampledAt: null,
      inventories: null,
    }
    tx.machine.findUnique.mockResolvedValue(machine)
    expect(await recordMachineHeartbeat('tenant', 'machine', {}, 10_000n)).toBe(
      machine
    )
    expect(tx.machine.update).not.toHaveBeenCalled()
    expect(tx.runDispatchItem.findMany).not.toHaveBeenCalled()
  })

  it('reconciles an orphan on a machine heartbeat without a live view request', async () => {
    tx.machine.findUnique.mockResolvedValue({
      sampledAt: null,
      inventories: null,
    })
    tx.execution.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'orphan' }])
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'orphan' }])
    tx.execution.updateManyAndReturn.mockResolvedValueOnce([{ id: 'orphan' }])
    await recordMachineHeartbeat('tenant', 'machine', {}, 10_000n)
    expect(tx.execution.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant',
          id: { in: ['orphan'] },
        }),
        data: expect.objectContaining({
          finishedAt: 10_000n,
          terminationReason: expect.stringMatching(/^lost: /),
        }),
      })
    )
  })

  it('stores the incoming process observations before checking for orphans', async () => {
    const process = {
      pid: 42,
      startTime: '100',
      harness: 'codex',
      parents: [],
      cwd: null,
      cpuPercent: null,
      rssBytes: null,
      account: null,
      executionId: 'live',
      protected: false,
      protectedReason: null,
    }
    tx.machine.findUnique.mockResolvedValue({
      sampledAt: null,
      inventories: null,
    })
    tx.machine.findMany.mockImplementationOnce(async () => [
      {
        observedProcesses:
          tx.machine.update.mock.calls[0]?.[0].data.observedProcesses,
      },
    ])

    await recordMachineHeartbeat(
      'tenant',
      'machine',
      { processes: [process] },
      10_000n
    )

    expect(tx.execution.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ NOT: { id: { in: ['live'] } } }),
      })
    )
  })

  it('serializes first enrollment and stores only the supplied hash', async () => {
    expect(await enrollMachine(input)).toBe('enrolled')
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2)
    expect(tx.$executeRaw.mock.calls.map((call) => call[1])).toEqual([
      'tenant:machine-enroll',
      'tenant:machine',
    ])
    expect(tx.machine.findUnique).toHaveBeenCalledWith({
      where: { tenantId_id: { tenantId: 'tenant', id: 'machine' } },
    })
    expect(tx.machineEnrollment.create).toHaveBeenCalledWith({
      data: {
        id: 'credential',
        tenantId: 'tenant',
        machineId: 'machine',
        tokenHash: 'hash-only',
        createdAt: 1000n,
      },
    })
  })
  it('refuses a copied identity even with a matching credential', async () => {
    tx.machine.findUnique.mockResolvedValue({ osFingerprint: 'b'.repeat(64) })
    expect(await enrollMachine(input)).toBe('fingerprint-conflict')
    expect(tx.machine.upsert).not.toHaveBeenCalled()
  })
  it('requires a live credential to update fixed facts and never mints another on retries', async () => {
    tx.machine.findUnique.mockResolvedValue({
      osFingerprint: facts.osFingerprint,
    })
    expect(await enrollMachine(input)).toBe('credential-invalid')
    expect(tx.machine.upsert).not.toHaveBeenCalled()
    tx.machineEnrollment.findFirst.mockResolvedValue({ id: 'credential' })
    expect(await enrollMachine(input)).toBe('enrolled')
    expect(tx.machineEnrollment.findFirst).toHaveBeenLastCalledWith({
      where: {
        tenantId: 'tenant',
        machineId: 'machine',
        tokenHash: 'presented-hash',
        revokedAt: null,
      },
    })
    expect(tx.machineEnrollment.create).not.toHaveBeenCalled()
  })
  it('permits claiming a backfilled machine once', async () => {
    tx.machine.findUnique.mockResolvedValue({ osFingerprint: null })
    expect(await enrollMachine({ ...input, presentedHash: null })).toBe(
      'enrolled'
    )
    expect(tx.machineEnrollment.create).toHaveBeenCalledOnce()
  })
  it('does not regress sampling freshness when an older heartbeat arrives', async () => {
    tx.machine.findUnique.mockResolvedValue({
      sampledAt: 2000n,
      inventories: null,
    })
    await recordMachineHeartbeat(
      'tenant',
      'machine',
      { sampledAt: 1000 },
      2001n
    )
    expect(tx.machine.update.mock.calls[0]![0].data).not.toHaveProperty(
      'sampledAt'
    )
    await recordMachineHeartbeat(
      'tenant',
      'machine',
      { sampledAt: 2002 },
      2002n
    )
    expect(tx.machine.update.mock.calls[1]![0].data).toHaveProperty(
      'sampledAt',
      2002n
    )
  })

  it('persists and clears T3 environment metadata on enrollment and heartbeat', async () => {
    const linked = [
      { id: 'env_peer', label: 'Peer', url: 'https://peer.test', status: 'ok' },
    ]
    tx.machine.upsert.mockResolvedValue({ id: 'machine' })
    tx.machineEnrollment.create.mockResolvedValue({ id: 'enr_2' })

    await enrollMachine({
      ...input,
      enrollment: {
        ...input.enrollment,
        label: 'hz-t3',
        facts: {
          ...facts,
          t3EnvironmentId: 'env_main',
          t3Version: '0.12.0',
          t3LinkedEnvironments: linked,
        },
      },
    })
    expect(tx.machine.upsert.mock.calls[0]![0].update).toMatchObject({
      t3EnvironmentId: 'env_main',
      t3Version: '0.12.0',
      t3LinkedEnvironments: linked,
    })

    tx.machine.findUnique.mockResolvedValue({
      sampledAt: 1000n,
      inventories: null,
    })
    tx.machine.update.mockResolvedValue({ id: 'machine' })

    await recordMachineHeartbeat(
      'tenant',
      'machine',
      {
        t3EnvironmentId: 'env_main',
        t3Version: '0.12.1',
        t3LinkedEnvironments: linked,
      },
      1010n
    )
    expect(tx.machine.update.mock.calls[0]![0].data).toMatchObject({
      t3EnvironmentId: 'env_main',
      t3Version: '0.12.1',
      t3LinkedEnvironments: linked,
    })

    await recordMachineHeartbeat(
      'tenant',
      'machine',
      {
        t3LinkedEnvironments: null,
      },
      1020n
    )
    expect(tx.machine.update.mock.calls[1]![0].data).toHaveProperty(
      't3LinkedEnvironments'
    )
    expect(
      tx.machine.update.mock.calls[1]![0].data.t3LinkedEnvironments
    ).not.toBeNull()
  })

  it('retires superseded duplicate machine rows and folds open dispatch items onto the new machine on enrollment', async () => {
    tx.machine.findMany.mockResolvedValueOnce([
      { id: 'old_machine', ownerUserId: null },
      { id: 'worker-1', ownerUserId: null },
      { id: 'someone_elses', ownerUserId: 'usr_other' },
    ])

    expect(await enrollMachine({ ...input, ownerUserId: 'usr_owner' })).toBe(
      'enrolled'
    )

    expect(tx.machineEnrollment.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        machineId: { in: ['old_machine', 'worker-1'] },
        revokedAt: null,
      },
      data: { revokedAt: 1000n },
    })
    expect(tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        machineId: { in: ['old_machine', 'worker-1'] },
        state: { notIn: ['completed', 'failed', 'cancelled', 'expired'] },
      },
      data: { machineId: 'machine', updatedAt: 1000n },
    })
  })

  it('renews active and recovering dispatch item leases on machine heartbeat for live workers', async () => {
    const now = 20_000n
    tx.machine.findUnique.mockResolvedValue({
      sampledAt: 19_900n,
      inventories: null,
    })
    tx.machine.update.mockResolvedValue({
      id: 'machine',
      observedProcesses: [{ executionId: 'agex_obs', pid: 4001 }],
    })
    tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_obs', taskId: 'agex_obs', state: 'recovering' },
      { id: 'rdi_bind', taskId: 'agex_bind', state: 'running' },
      { id: 'rdi_stale', taskId: 'agex_stale', state: 'running' },
    ])
    tx.executionRuntimeBinding.findMany.mockResolvedValueOnce([
      {
        executionId: 'agex_bind',
        machineId: 'machine',
        pid: 4002,
        heartbeatAt: 19_950n,
        runtimeUpdatedAt: 19_950n,
        runtimeStatus: 'running',
      },
      {
        executionId: 'agex_stale',
        machineId: 'machine',
        pid: 4003,
        heartbeatAt: 10_000n,
        runtimeUpdatedAt: 10_000n,
        runtimeStatus: 'running',
      },
    ])

    await recordMachineHeartbeat('tenant', 'machine', {}, now)

    expect(tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_obs', 'rdi_bind'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: now + 600n,
        updatedAt: now,
      },
    })
    expect(tx.runDispatchAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        itemId: { in: ['rdi_obs', 'rdi_bind'] },
        finishedAt: null,
      },
      data: { heartbeatAt: now, leaseExpiresAt: now + 600n },
    })
  })

  it('promotes queued dispatch items to running when a machine heartbeat observes their live process', async () => {
    const now = 21_000n
    tx.machine.findUnique.mockResolvedValue({
      sampledAt: 20_900n,
      inventories: null,
    })
    tx.machine.update.mockResolvedValue({
      id: 'machine',
      observedProcesses: [{ executionId: 'agex_started', pid: 4100 }],
    })
    tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_started', taskId: 'agex_started', state: 'queued' },
      { id: 'rdi_waiting', taskId: 'agex_waiting', state: 'queued' },
    ])
    tx.executionRuntimeBinding.findMany.mockResolvedValueOnce([])

    await recordMachineHeartbeat('tenant', 'machine', {}, now)

    expect(tx.runDispatchItem.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        machineId: 'machine',
        state: { notIn: ['completed', 'failed', 'cancelled', 'expired'] },
      },
      select: { id: true, taskId: true, state: true },
    })
    expect(tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_started'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: now + 600n,
        updatedAt: now,
      },
    })
  })
})
