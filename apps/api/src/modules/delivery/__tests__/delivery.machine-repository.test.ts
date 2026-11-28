import { beforeEach, describe, expect, it, vi } from 'vitest'
const { tx, database } = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    machine: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    machineEnrollment: { findFirst: vi.fn(), create: vi.fn() },
  }
  return {
    tx,
    database: {
      $transaction: vi.fn(async (run: (client: typeof tx) => unknown) =>
        run(tx)
      ),
    },
  }
})
vi.mock('../../../db/index.js', () => ({ prisma: database }))
import {
  enrollMachine,
  recordMachineHeartbeat,
} from '../delivery.machine-repository.js'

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
  now: 1000n,
}
beforeEach(() => {
  vi.clearAllMocks()
  tx.machine.findUnique.mockResolvedValue(null)
  tx.machineEnrollment.findFirst.mockResolvedValue(null)
})

describe('delivery.machine repository', () => {
  it('serializes first enrollment and stores only the supplied hash', async () => {
    expect(await enrollMachine(input)).toBe('enrolled')
    expect(tx.$executeRaw).toHaveBeenCalledOnce()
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
})
