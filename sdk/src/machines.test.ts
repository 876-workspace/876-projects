import { describe, expect, it } from 'vitest'
import {
  agentLine,
  collectionLeaseRequestSchema,
  enrollMachineSchema,
  fleetAccountSchema,
  heavyEntryLine,
  heavyWaiterLine,
  machineFactsSchema,
  machineHeartbeatResponseSchema,
  machineHeartbeatSchema,
  machineOpenSessionsResponseSchema,
  machineHeavyStatsSchema,
  machineSchema,
  machineSnapshotSchema,
  machinesSummary,
  machineSummary,
  observedProcessSchema,
  operationLockLine,
  quotaCheckIn,
  type FleetAccount,
  type FleetAgent,
  type FleetStatus,
  type Machine,
  type MachineHeavyEntry,
  type MachineHeavyWaiter,
  type MachineSnapshot,
} from './machines.js'

const gb = 1024 ** 3

it('dates each account quota reading, including low stale readings and exactly 10% remaining', () => {
  const account: FleetAccount = {
    accountRef: 'account',
    label: 'Claude Work',
    providerKey: 'anthropic',
    kind: 'subscription',
    status: 'active',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    nextAvailableAt: null,
    stale: false,
    windows: [
      {
        harnessKey: 'claude',
        accountRef: 'account',
        bucket: 'claude',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: 93,
        limit: 100,
        usedPercent: 93,
        state: 'available',
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 10000,
        resetsIn: null,
        observedAt: 1000,
        observedOnMachineId: null,
      },
    ],
  }
  const [window] = account.windows
  const checkIn = quotaCheckIn(
    [
      account,
      {
        ...account,
        accountRef: 'other',
        label: 'Claude Personal',
        windows: [
          {
            ...window!,
            accountRef: 'other',
            observedAt: 1001,
            used: 90,
            usedPercent: 90,
          },
        ],
      },
      { ...account, accountRef: 'empty', label: 'Claude Empty', windows: [] },
    ],
    1901
  )
  expect(checkIn).toMatchObject({
    latestObservedAt: 1001,
    ageSeconds: 900,
    stale: false,
    underTenPercent: ['account'],
  })
  expect(checkIn.text).toContain(
    'anthropic (Claude Work) (under 10%) · 7% left in claude/weekly · 1970-01-01T00:16:40.000Z (16m ago, stale)'
  )
  expect(checkIn.text).toContain('anthropic (Claude Personal) · 10% left')
  expect(checkIn.text).toContain('anthropic (Claude Empty) · no reading')

  expect(checkIn.text).toContain(
    'source: reported telemetry · resets 1970-01-01T02:46:40.000Z'
  )
  expect(
    quotaCheckIn(
      [{ ...account, windows: [{ ...window!, resetsAt: null }] }],
      1901
    ).text
  ).toContain('reset unknown')
  const future = quotaCheckIn(
    [
      {
        ...account,
        windows: [{ ...window!, provenance: 'reader', resetsAt: 2500 }],
      },
    ],
    1901
  )
  expect(future.text).toContain(
    'source: local reader · resets 1970-01-01T00:41:40.000Z'
  )
  const passed = quotaCheckIn(
    [
      {
        ...account,
        windows: [{ ...window!, resetsAt: 1800 }],
      },
    ],
    1901
  )
  expect(passed.text).not.toContain('7% left')
  expect(passed.text).toContain('last reset 1970-01-01T00:30:00.000Z')

  const cleared = quotaCheckIn(
    [{ ...account, windows: [{ ...window!, cleared: true }] }],
    1901
  )
  expect(cleared.latestObservedAt).toBeNull()
  expect(cleared.underTenPercent).toEqual([])
  const overlapping = quotaCheckIn(
    [
      {
        ...account,
        windows: [
          { ...window!, rawId: 'first', usedPercent: 93, provenance: 'reader' },
          {
            ...window!,
            rawId: 'second',
            usedPercent: 20,
            provenance: 'reported',
          },
        ],
      },
    ],
    1901
  )
  expect(overlapping.accounts[0]?.windowLines[0]).toMatch(
    /7% left.*source: local reader/
  )
  expect(overlapping.accounts[0]?.windowLines[1]).toMatch(
    /80% left.*source: reported telemetry/
  )

  const multiBucket = quotaCheckIn(
    [
      {
        ...account,
        accountRef: 'agy2',
        label: 'Agy 2',
        providerKey: 'google',
        windows: [
          {
            ...window!,
            harnessKey: 'agy',
            accountRef: 'agy2',
            bucket: 'claude',
            state: 'exhausted',
            used: 100,
            usedPercent: 100,
            observedAt: 1850,
          },
          {
            ...window!,
            harnessKey: 'agy',
            accountRef: 'agy2',
            bucket: 'gemini',
            windowKind: 'five_hour',
            state: 'available',
            used: 15,
            usedPercent: 15,
            observedAt: 1850,
          },
        ],
      },
    ],
    1901
  )
  expect(multiBucket.underTenPercent).toEqual(['agy2'])
  expect(multiBucket.text).toContain('0% left in claude/weekly')
  expect(multiBucket.text).toContain('85% left in gemini/five_hour')
})

it('lists an account once and counts the installs not linked to it', () => {
  const account: FleetAccount = {
    accountRef: 'one',
    label: 'agy',
    providerKey: 'google',
    kind: 'subscription',
    status: 'active',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    nextAvailableAt: null,
    stale: true,
    windows: [],
  }
  const checkIn = quotaCheckIn(
    [
      { ...account, planLabel: 'Pro' },
      { ...account, accountRef: 'two', machines: ['m1'] },
      { ...account, accountRef: 'three', label: 'agy2' },
      { ...account, accountRef: 'four', providerKey: 'anthropic' },
    ],
    1000
  )
  expect(checkIn.text.split('\n').slice(1)).toEqual([
    'google Pro (agy) (1 install not linked) · no reading',
    'google (agy2) · no reading',
    'anthropic (agy) · no reading',
  ])
})

it('marks a disabled account as paused', () => {
  const account: FleetAccount = {
    accountRef: 'one',
    label: 'agy',
    providerKey: 'google',
    kind: 'subscription',
    status: 'disabled',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    nextAvailableAt: null,
    stale: true,
    windows: [],
  }
  expect(quotaCheckIn([account], 1000).text).toContain(
    'google (agy) (paused) · no reading'
  )
})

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
    label: 'worker-1',
    role: 'interactive',
    online: true,
    draining: false,
    sampledAt: 1700,
    lastHeartbeatAt: 1700,
    snapshot: buildSnapshot(),
    learnedLimits: [],
    agents: [],
    stopCandidates: [],
    cleanup: null,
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
    [
      'invalid provenance',
      { entries: [buildEntry({ provenance: 'manual' as never })] },
    ],
    [
      'invalid waiter class',
      { waiters: [buildWaiter({ class: 'observed' as never })] },
    ],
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
  it('does not report high memory pressure when only CPU PSI is high', () => {
    const machine = buildMachine({
      snapshot: buildSnapshot({
        totalMemoryBytes: 3.7 * gb,
        availableMemoryBytes: 2.6 * gb,
        freeMemoryBytes: gb,
        memoryPressure: 0,
        cpuPressure: 28,
      }),
    })
    expect(machineSummary(machine)).toBe(
      'worker-1 2.6/3.7 GB free, memory pressure low, CPU pressure high'
    )
  })

  it('presents live worker slots alongside physical memory', () => {
    const snapshot = machineSnapshotSchema.parse(
      buildSnapshot({
        workerHeadroom: { workers: 2, maxWorkers: 4 },
      })
    )
    const machine = buildMachine({ snapshot })
    expect(machineSummary(machine)).toContain('workers 2/4')
    expect(machineSummary(machine)).toContain('3.0/8.0 GB free')
  })

  it('keeps missing PSI readings distinct from measured low pressure', () => {
    const machine = buildMachine({
      snapshot: buildSnapshot({ memoryPressure: null, cpuPressure: 0 }),
    })
    expect(machineSummary(machine)).toContain(
      'memory pressure unknown, CPU pressure low'
    )
  })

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
    expect(machineSummary(idle)).toBe(
      'worker-1 3.0/8.0 GB free, memory pressure low, CPU pressure low'
    )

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
      'worker-1 3.0/8.0 GB free, memory pressure low, CPU pressure low, heavy 1 running, 1 waiting'
    )
    const fleet: FleetStatus = {
      object: 'fleet',
      machines: [busy],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [],
    }
    expect(machinesSummary(fleet)).toBe(
      'Machines: worker-1 3.0/8.0 GB free, memory pressure low, CPU pressure low, heavy 1 running, 1 waiting'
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

const baseFacts = {
  os: 'linux',
  arch: 'x64',
  kernel: '6.8.0',
  cpuModel: 'AMD EPYC',
  cpuCount: 4,
  totalMemoryBytes: 8_000_000_000,
  diskTotalBytes: 100_000_000_000,
  diskFreeBytes: 50_000_000_000,
  osFingerprint: 'a'.repeat(64),
}

describe('machine T3 schemas and formatting', () => {
  it('accepts optional T3 metadata on machine facts and heartbeats', () => {
    const linked = [
      {
        id: 'env_remote',
        label: 'Workstation',
        url: 'https://t3.example.test',
        status: 'connected',
      },
    ]
    const facts = machineFactsSchema.parse({
      ...baseFacts,
      t3EnvironmentId: 'env_local',
      t3Version: '0.12.0',
      t3LinkedEnvironments: linked,
    })
    expect(facts.t3EnvironmentId).toBe('env_local')
    expect(facts.t3Version).toBe('0.12.0')
    expect(facts.t3LinkedEnvironments).toEqual(linked)

    const heartbeat = machineHeartbeatSchema.parse({
      t3EnvironmentId: 'env_local',
      t3Version: '0.12.1',
      t3LinkedEnvironments: linked,
      processes: [
        observedProcessSchema.parse({
          pid: 4242,
          startTime: '100',
          harness: 'codex',
          parents: [{ pid: 4000, name: 't3' }],
          cwd: '/repo',
          cpuPercent: 1.5,
          rssBytes: 4096,
          account: null,
          executionId: 'agex_1',
          protected: false,
          protectedReason: null,
          t3Thread: true,
          threadRef: 'thr_123',
          runRef: 'turn_456',
        }),
      ],
    })
    expect(heartbeat.processes?.[0]).toMatchObject({
      t3Thread: true,
      threadRef: 'thr_123',
      runRef: 'turn_456',
    })
  })

  it('validates acceptedT3Executions on heartbeat responses', () => {
    const parsed = machineHeartbeatResponseSchema.parse({
      draining: false,
      repositories: [{ id: 'repo_1', url: 'https://github.com/org/repo' }],
      acceptedT3Executions: [
        {
          executionId: 'agex_1',
          organizationId: 'org_1',
          threadRef: 'thr_123',
          runRef: null,
          environmentUrl: 'https://t3.example.test',
        },
      ],
    })
    expect(parsed.acceptedT3Executions).toHaveLength(1)
  })

  it('keeps standard agentLine output intact and appends T3 markers when present', () => {
    const baseAgent: FleetAgent = {
      provenance: 'reported',
      harness: 'codex',
      accountRef: null,
      accountLabel: 'work',
      model: 'gpt-5',
      runId: 'run_1',
      executionId: 'agex_1',
      pid: 9001,
      state: 'running',
      linked: true,
      protected: false,
      startedAt: 1000,
      cwd: '/repo',
    }
    expect(agentLine(baseAgent, 1030)).toBe(
      '  codex · work · gpt-5 · run run_1 · running · reported · 1m · pid 9001'
    )
    expect(
      agentLine(
        {
          ...baseAgent,
          t3Thread: true,
          threadRef: 'thr_123',
        },
        1030
      )
    ).toBe(
      '  codex · work · gpt-5 · run run_1 · running · reported · 1m · pid 9001 · t3-thread · thread:thr_123'
    )
  })
})

describe('machine heavy stats', () => {
  const stats = {
    sinceDays: 7,
    computedAt: 1700,
    keys: [
      {
        key: 'vitest:cli',
        p90PeakMb: 1536,
        p90DurationMs: 90_000,
        samples: 12,
        machineMb: 3814,
      },
    ],
    cannotFit: [
      {
        key: 'next-build',
        reason: 'next-build needs 3.0 GB; this machine has 3.7 GB',
      },
    ],
    daily: [{ date: '2026-11-14', waitMinutes: 4.5 }],
    totals: { waitMinutes: 4.5 },
  }

  it('is accepted on heartbeats and machines and optional on both', () => {
    expect(
      machineHeartbeatSchema.parse({ heavyStats: stats }).heavyStats
    ).toEqual(stats)
    expect(machineHeartbeatSchema.parse({}).heavyStats).toBeUndefined()
    expect(
      machineSchema.parse(buildMachine({ heavyStats: stats })).heavyStats
    ).toEqual(stats)
    expect(
      machineSchema.parse(buildMachine({ heavyStats: null })).heavyStats
    ).toBeNull()
  })

  it('rejects unknown fields, bad dates and negative wait minutes', () => {
    expect(
      machineHeavyStatsSchema.safeParse({ ...stats, extra: 1 }).success
    ).toBe(false)
    expect(
      machineHeavyStatsSchema.safeParse({
        ...stats,
        daily: [{ date: 'yesterday', waitMinutes: 1 }],
      }).success
    ).toBe(false)
    expect(
      machineHeavyStatsSchema.safeParse({
        ...stats,
        totals: { waitMinutes: -1 },
      }).success
    ).toBe(false)
  })
})

describe('fleet ownership contracts', () => {
  it('accepts a visibility at enrollment and rejects an unknown one', () => {
    const facts = {
      os: 'linux',
      arch: 'x64',
      kernel: '7',
      cpuModel: 'c',
      cpuCount: 2,
      totalMemoryBytes: 1,
      diskTotalBytes: null,
      diskFreeBytes: null,
      osFingerprint: 'a'.repeat(64),
    }
    expect(
      enrollMachineSchema.safeParse({
        machineId: 'm',
        label: 'm',
        facts,
        visibility: 'organization',
      }).success
    ).toBe(true)
    expect(
      enrollMachineSchema.safeParse({
        machineId: 'm',
        label: 'm',
        facts,
        visibility: 'public',
      }).success
    ).toBe(false)
  })
  it('bounds a collection lease request', () => {
    expect(
      collectionLeaseRequestSchema.safeParse({ accountRefs: [] }).success
    ).toBe(false)
    expect(
      collectionLeaseRequestSchema.safeParse({ accountRefs: ['a'] }).success
    ).toBe(true)
    expect(
      collectionLeaseRequestSchema.safeParse({ accountRefs: ['a'], x: 1 })
        .success
    ).toBe(false)
  })
})

describe('machine installedTools schema', () => {
  it('accepts installedTools on machine facts and machine schema and rejects malformed entries', () => {
    const installedTools = [
      {
        harnessKey: 'claude-code',
        binary: 'claude',
        path: '/usr/local/bin/claude',
        version: '2.1.337',
      },
      {
        harnessKey: 'antigravity',
        binary: 'agy',
        path: '/usr/local/bin/agy',
        version: null,
      },
    ]
    const parsedFacts = machineFactsSchema.parse({
      ...baseFacts,
      installedTools,
    })
    expect(parsedFacts.installedTools).toEqual(installedTools)

    const parsedMachine = machineSchema.parse(
      buildMachine({ facts: parsedFacts })
    )
    expect(parsedMachine.facts?.installedTools).toEqual(installedTools)

    expect(
      machineFactsSchema.safeParse({
        ...baseFacts,
        installedTools: [{ ...installedTools[0], extra: true }],
      }).success
    ).toBe(false)
    expect(
      machineFactsSchema.safeParse({
        ...baseFacts,
        installedTools: [{ ...installedTools[0], binary: '' }],
      }).success
    ).toBe(false)
  })
})

describe('fleet account plan schema and CLI formatting', () => {
  it('validates account plan summary and shows plan name in quotaCheckIn', () => {
    const account: FleetAccount = fleetAccountSchema.parse({
      accountRef: 'ref_claude',
      label: 'claude',
      providerKey: 'anthropic',
      kind: 'subscription',
      planLabel: 'pro',
      plan: {
        id: 'aipl_claude_pro',
        key: 'claude-pro',
        name: 'Claude Pro',
        prices: [{ amount: '20', currency: 'USD', period: 'month' }],
        buckets: [
          { key: 'five_hour', windowMinutes: 300, notes: 'Rolling 5-hour cap' },
        ],
      },
      status: 'active',
      machines: ['mach_1'],
      installs: [
        {
          machineId: 'mach_1',
          harnessKey: 'claude',
          configLocation: '~/.claude',
        },
      ],
      tightestWindow: null,
      suspendedModels: [],
      stale: false,
      nextAvailableAt: null,
      windows: [],
    })
    expect(account.plan?.name).toBe('Claude Pro')
    expect(quotaCheckIn([account], 1000).text).toContain(
      'Claude (claude) · Claude Pro · no reading'
    )
  })
})

it('shows "refused: <cause>" instead of "needs verification" for a refused account', () => {
  const account: FleetAccount = {
    accountRef: 'acct',
    label: 'Claude Two',
    providerKey: 'anthropic',
    kind: 'subscription',
    status: 'active',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    nextAvailableAt: null,
    stale: false,
    windows: [
      {
        harnessKey: 'claude',
        accountRef: 'acct',
        bucket: 'claude',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: null,
        state: 'exhausted',
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 500,
        resetsIn: null,
        observedAt: 400,
        observedOnMachineId: null,
      },
    ],
  }
  expect(quotaCheckIn([account], 1000).text).toContain('needs verification')
  const route = {
    id: 'r',
    scopeKey: 'claude|acct|*|*',
    harnessKey: 'claude',
    accountRef: 'acct',
    model: null,
    bucket: null,
    status: 'suspended' as const,
    reason: 'auth' as const,
    resetAt: null,
    detail: 'Account subscription refused (billing)',
    observedByExecutionId: null,
    observedAt: 900,
    createdAt: 900,
    updatedAt: 900,
  }
  const text = quotaCheckIn([account], 1000, [route]).text
  expect(text).toContain(
    'refused: Account subscription refused (billing) in claude/weekly'
  )
  expect(text).not.toContain('needs verification')
  expect(
    quotaCheckIn([{ ...account, windows: [] }], 1000, [route]).text
  ).toContain('· refused: Account subscription refused (billing)')
  const revoked =
    'Codex refresh token revoked on test-machine. Sign in separately on that machine with codex login --device-auth.'
  const codex = {
    ...account,
    providerKey: 'openai',
    windows: [
      account.windows[0]!,
      { ...account.windows[0]!, windowKind: 'session' as const },
    ],
  }
  const warning = quotaCheckIn([codex], 1000, [
    { ...route, harnessKey: 'codex', detail: revoked },
  ]).text
  expect(warning.split(revoked)).toHaveLength(2)
})

describe('machine open sessions', () => {
  it('parses the orphan-check rows and rejects a non-integer pid', () => {
    const row = {
      id: 'exe_1',
      parentId: null,
      briefId: null,
      nativeRef: null,
      provider: 'local',
      authority: 'observed',
      status: 'running',
      pid: 42,
      pidStartTime: '77',
      startedAt: null,
      heartbeatAt: null,
      updatedAt: null,
    }
    expect(machineOpenSessionsResponseSchema.parse([row])).toEqual([row])
    expect(
      machineOpenSessionsResponseSchema.safeParse([{ ...row, pid: 1.5 }])
        .success
    ).toBe(false)
  })
})
