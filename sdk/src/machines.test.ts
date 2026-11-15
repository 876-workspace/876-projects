import { describe, expect, it } from 'vitest'
import {
  heavyEntryLine,
  heavyWaiterLine,
  machineSchema,
  machineSnapshotSchema,
  machineSummary,
  machinesSummary,
  operationLockLine,
  type FleetStatus,
  type Machine,
  type MachineHeavyEntry,
  type MachineHeavyWaiter,
  type MachineSnapshot,
} from './machines.js'

const gb = 1024 ** 3

function buildSnapshot(
  overrides: Partial<MachineSnapshot> = {}
): MachineSnapshot {
  return {
    sampledAt: 1700,
    cpuUtilization: 0.25,
    freeMemoryBytes: 2 * gb,
    availableMemoryBytes: 3 * gb,
    totalMemoryBytes: 8 * gb,
    loadAverage: [0.5, 0.4, 0.3],
    swapTotalBytes: 4 * gb,
    swapFreeBytes: 4 * gb,
    cpuPressure: 1.5,
    memoryPressure: 2.0,
    diskTotalBytes: 100 * gb,
    diskFreeBytes: 60 * gb,
    processIds: ['exe_1'],
    queuedCount: 0,
    ...overrides,
  }
}

function buildEntry(
  overrides: Partial<MachineHeavyEntry> = {}
): MachineHeavyEntry {
  return {
    key: 'tsc:apps-api',
    class: 'check',
    provenance: 'guarded',
    who: 'orchestrator in 876-projects (exe_1 / run_1)',
    startedAt: 1520,
    rssMb: 2969.6,
    peakMb: 3174.4,
    pidStart: '41822:987654',
    ...overrides,
  }
}

function buildWaiter(
  overrides: Partial<MachineHeavyWaiter> = {}
): MachineHeavyWaiter {
  return {
    key: 'vitest:cli',
    class: 'test',
    position: 1,
    who: 'worker (exe_2 / run_1)',
    waitedMs: 15_000,
    behindKey: 'tsc:apps-api',
    ...overrides,
  }
}

function buildMachine(overrides: Partial<Machine> = {}): Machine {
  return {
    object: 'machine',
    id: 'mach_main',
    label: 'hz-main',
    role: 'interactive',
    online: true,
    draining: false,
    sampledAt: 1700,
    lastHeartbeatAt: 1700,
    snapshot: buildSnapshot(),
    learnedLimits: [],
    agents: [],
    ...overrides,
  }
}

describe('machineSnapshotSchema heavy block', () => {
  it('accepts snapshots without a heavy block', () => {
    const parsed = machineSnapshotSchema.safeParse(buildSnapshot())
    expect(parsed.success).toBe(true)
  })

  it('validates a full heavy block including observed, queued, and guarded entries and waiters', () => {
    const heavy = {
      entries: [
        buildEntry(),
        buildEntry({
          key: 'observed:cargo:build',
          class: 'observed',
          provenance: 'observed',
          who: 'unattributed',
          startedAt: 1650,
          rssMb: 1536,
          peakMb: 1536,
          pidStart: '9120:111222',
        }),
        buildEntry({
          key: 'projects:build',
          class: 'build',
          provenance: 'queued',
        }),
      ],
      waiters: [
        buildWaiter(),
        buildWaiter({
          key: 'pnpm:install',
          class: 'install',
          position: 2,
          waitedMs: undefined,
          behindKey: undefined,
        }),
      ],
      memAvailableMb: 3072,
      availableMemoryBytes: 3 * gb,
      memoryPressure: null,
    }
    const parsed = machineSnapshotSchema.safeParse(buildSnapshot({ heavy }))
    expect(parsed).toEqual({
      success: true,
      data: expect.objectContaining({ heavy }),
    })
  })

  it.each([
    ['unknown property on heavy', { extra: true }],
    ['negative memAvailableMb', { memAvailableMb: -1 }],
    ['memoryPressure above 100', { memoryPressure: 101 }],
    ['invalid provenance', { entries: [buildEntry({ provenance: 'manual' as never })] }],
    ['invalid waiter class', { waiters: [buildWaiter({ class: 'observed' as never })] }],
    ['zero waiter position', { waiters: [buildWaiter({ position: 0 })] }],
    ['negative rssMb', { entries: [buildEntry({ rssMb: -10 })] }],
    ['empty pidStart', { entries: [buildEntry({ pidStart: '' })] }],
  ])('rejects invalid heavy payload (%s)', (_label, patch) => {
    const baseHeavy = {
      entries: [],
      waiters: [],
      memAvailableMb: 2048,
      availableMemoryBytes: 2 * gb,
      memoryPressure: 0,
    }
    const parsed = machineSnapshotSchema.safeParse(
      buildSnapshot({ heavy: { ...baseHeavy, ...patch } as never })
    )
    expect(parsed.success).toBe(false)
  })
})

describe('machine heavy summaries and formatting lines', () => {
  it('omits heavy counts when idle and includes running/waiting counts when active', () => {
    const idle = buildMachine({
      snapshot: buildSnapshot({
        heavy: {
          entries: [],
          waiters: [],
          memAvailableMb: 3072,
          availableMemoryBytes: 3 * gb,
          memoryPressure: 2,
        },
      }),
    })
    expect(machineSummary(idle)).toBe('hz-main 3.0/8.0 GB free, pressure low')

    const busy = buildMachine({
      snapshot: buildSnapshot({
        heavy: {
          entries: [buildEntry()],
          waiters: [buildWaiter()],
          memAvailableMb: 3072,
          availableMemoryBytes: 3 * gb,
          memoryPressure: 2,
        },
      }),
    })
    expect(machineSummary(busy)).toBe(
      'hz-main 3.0/8.0 GB free, pressure low, heavy 1 running, 1 waiting'
    )
    const fleet: FleetStatus = {
      object: 'fleet',
      machines: [busy],
      suspendedRoutes: [],
    }
    expect(machinesSummary(fleet)).toBe(
      'Machines: hz-main 3.0/8.0 GB free, pressure low, heavy 1 running, 1 waiting'
    )
  })

  it('formats heavy entry and waiter lines deterministically', () => {
    expect(heavyEntryLine(buildEntry({ startedAt: 1685 }), 1700)).toBe(
      '  heavy running tsc:apps-api · check · guarded · orchestrator in 876-projects (exe_1 / run_1) · 2.9 GB (peak 3.1 GB) · 15s · pid 41822:987654'
    )
    expect(heavyEntryLine(buildEntry({ startedAt: 1520 }), 1700)).toBe(
      '  heavy running tsc:apps-api · check · guarded · orchestrator in 876-projects (exe_1 / run_1) · 2.9 GB (peak 3.1 GB) · 3m · pid 41822:987654'
    )
    expect(heavyWaiterLine(buildWaiter())).toBe(
      '  heavy waiting #1 vitest:cli · test · worker (exe_2 / run_1) · behind tsc:apps-api · waited 15s'
    )
    expect(
      heavyWaiterLine(
        buildWaiter({
          position: 2,
          behindKey: undefined,
          waitedMs: undefined,
        })
      )
    ).toBe('  heavy waiting #2 vitest:cli · test · worker (exe_2 / run_1)')
  })

  it('validates learnedLimits inside heavy snapshots, locks on machineSchema, and formats operationLockLine', () => {
    const lock = {
      object: 'operation-lock' as const,
      scope: 'deploy:prod',
      holderExecutionId: 'agex_1',
      machineId: 'mach_main',
      fencingToken: '42',
      expiresAt: 1745,
    }
    const heavyWithLimits = {
      entries: [],
      waiters: [],
      learnedLimits: ['vitest:cli needs 6.2 GB; this machine has 5.0 GB'],
      memAvailableMb: 2048,
      availableMemoryBytes: 2 * gb,
      memoryPressure: 1,
    }
    expect(
      machineSnapshotSchema.safeParse(buildSnapshot({ heavy: heavyWithLimits }))
    ).toEqual({
      success: true,
      data: expect.objectContaining({ heavy: heavyWithLimits }),
    })

    const parsedMachine = machineSchema.safeParse(
      buildMachine({
        learnedLimits: heavyWithLimits.learnedLimits,
        locks: [lock],
      })
    )
    expect(parsedMachine.success).toBe(true)
    expect(operationLockLine(lock, 1700)).toBe(
      '  lock deploy:prod holder=agex_1 machine=mach_main fence=42 (45s remaining, expiresAt 1745)'
    )
    expect(operationLockLine(lock, 1800)).toBe(
      '  lock deploy:prod holder=agex_1 machine=mach_main fence=42 (0s remaining, expiresAt 1745)'
    )
  })
})
