import type {
  FleetAccount,
  FleetStatus,
  Machine,
  UsageLimitReading,
} from '@876/projects/contracts'

export const NOW = 1_800_000_000
const GB = 1024 ** 3

export function reading(
  overrides: Partial<UsageLimitReading> = {}
): UsageLimitReading {
  return {
    harnessKey: 'claude',
    accountRef: 'acct_1',
    bucket: 'subscription',
    windowKind: 'five_hour',
    windowMinutes: 300,
    scope: 'account',
    rawId: null,
    scopeModel: null,
    unit: 'percent',
    used: null,
    limit: null,
    usedPercent: 40,
    state: 'available',
    provenance: 'reader',
    confidence: 'high',
    resetsAt: null,
    resetsIn: null,
    observedAt: NOW - 60,
    observedOnMachineId: 'machine_1',
    ...overrides,
  }
}

export function account(overrides: Partial<FleetAccount> = {}): FleetAccount {
  return {
    accountRef: 'acct_1',
    label: 'account-2',
    providerKey: 'anthropic',
    kind: 'subscription',
    status: 'active',
    machines: ['machine_1'],
    tightestWindow: null,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [],
    ...overrides,
  } as FleetAccount
}

export function machine(overrides: Partial<Machine> = {}): Machine {
  return {
    object: 'machine',
    id: 'machine_1',
    label: 'worker-1',
    role: 'interactive',
    online: true,
    draining: false,
    sampledAt: NOW - 30,
    lastHeartbeatAt: NOW - 30,
    snapshot: {
      sampledAt: NOW - 30,
      cpuUtilization: 0.2,
      freeMemoryBytes: 1 * GB,
      availableMemoryBytes: 3 * GB,
      totalMemoryBytes: 8 * GB,
      loadAverage: [0.5, 0.4, 0.3],
      swapTotalBytes: null,
      swapFreeBytes: null,
      cpuPressure: 1,
      memoryPressure: 2,
      diskTotalBytes: 100 * GB,
      diskFreeBytes: 40 * GB,
      processIds: [],
      queuedCount: 0,
    },
    facts: {
      os: 'linux',
      arch: 'x64',
      kernel: '6.8.0',
      cpuModel: 'EPYC',
      cpuCount: 4,
      totalMemoryBytes: 8 * GB,
      diskTotalBytes: 100 * GB,
      diskFreeBytes: 40 * GB,
      osFingerprint: 'a'.repeat(64),
    },
    learnedLimits: [],
    agents: [],
    stopCandidates: [],
    cleanup: null,
    ...overrides,
  } as Machine
}

export function fleet(overrides: Partial<FleetStatus> = {}): FleetStatus {
  return {
    object: 'fleet',
    machines: [machine()],
    protectedRules: [],
    suspendedRoutes: [],
    accounts: [],
    ...overrides,
  }
}
