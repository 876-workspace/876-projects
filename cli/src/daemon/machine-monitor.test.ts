import { mkdtemp, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DaemonApi } from './api.js'
import { Engine } from './engine.js'
import { emptyState } from './state.js'

const { facts, sample, collect, sampleSpy } = vi.hoisted(() => ({
  facts: {
    os: 'linux',
    arch: 'x64',
    kernel: 'synthetic',
    cpuModel: 'test',
    cpuCount: 4,
    totalMemoryBytes: 8000,
    diskTotalBytes: 10000,
    diskFreeBytes: 5000,
    osFingerprint: 'a'.repeat(64),
  },
  sample: {
    sampledAt: 1000,
    cpuUtilization: 0,
    freeMemoryBytes: 2000,
    availableMemoryBytes: 4000,
    totalMemoryBytes: 8000,
    loadAverage: [0, 0, 0],
    swapTotalBytes: 0,
    swapFreeBytes: 0,
    cpuPressure: 0,
    memoryPressure: 0,
    diskTotalBytes: 10000,
    diskFreeBytes: 5000,
    processIds: [],
    queuedCount: 0,
  },
  collect: vi.fn(),
  sampleSpy: vi.fn(),
}))
vi.mock('./machine.js', () => ({
  machineConfig: async () => ({
    label: 'hz-test',
    role: 'agents',
    roots: ['/synthetic/projects'],
  }),
  machineFacts: async () => facts,
  MachineSampler: class {
    sample = (...args: unknown[]) => sampleSpy(...args)
    shouldPublish = vi.fn().mockReturnValue(true)
    publishedSnapshot = vi.fn()
  },
  MachineInventory: class {
    collect = collect
  },
}))
import { MachineMonitor } from './machine-monitor.js'
import { ProcessObserver } from './observer.js'
import type { T3ProbeResult } from './runtimes/t3-probe.js'

const dirs: string[] = []
// Keep the tests hermetic: never probe a T3 server or coding tools on the host.
const noT3Options = {
  probeT3: async (): Promise<T3ProbeResult> => ({
    t3EnvironmentId: null,
    t3Version: null,
    t3LinkedEnvironments: [],
  }),
  probeInstalledTools: async () => [],
}
beforeEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  sampleSpy.mockResolvedValue(sample)
  collect.mockResolvedValue({
    refreshedAt: 1000,
    tools: [],
    credentials: [],
    checkouts: [],
  })
})
afterEach(async () => {
  vi.useRealTimers()
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})
async function home() {
  const dir = await mkdtemp(join(tmpdir(), '876-machine-monitor-'))
  dirs.push(dir)
  await mkdir(join(dir, '.876'))
  return dir
}

describe('machine monitor heartbeat integration', () => {
  it('keeps heartbeat rejection visible until a later acknowledgement', async () => {
    const dir = await home()
    const failed = new Error('machine revoked')
    const accepted = { draining: false, repositories: [] }
    const machineHeartbeat = vi.fn()
      .mockRejectedValueOnce(failed).mockResolvedValueOnce(accepted)
      .mockRejectedValueOnce(failed).mockResolvedValueOnce(accepted)
    const enrollMachine = vi.fn(async (_input, credential) => ({ machineId: 'machine', credential }))
    const api = { enrollMachine, machineHeartbeat } as unknown as DaemonApi
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, noT3Options)
    await expect(monitor.tick([], 0, true)).rejects.toThrow('machine revoked')
    expect(monitor.heartbeatStatus).toEqual({ lastAcknowledgedAt: null, error: 'machine revoked' })
    await monitor.tick([], 0, true)
    const lastAcknowledgedAt = monitor.heartbeatStatus.lastAcknowledgedAt
    expect(lastAcknowledgedAt).toEqual(expect.any(Number))
    await expect(monitor.tick([], 0, true)).rejects.toThrow('machine revoked')
    expect(monitor.heartbeatStatus).toEqual({ lastAcknowledgedAt, error: 'machine revoked' })
    await monitor.tick([], 0, true)
    expect(monitor.heartbeatStatus.error).toBeNull()
  })
  it('takes the session states along and hands their answers back', async () => {
    const dir = await home()
    const answers = [{ session: 'agex_1', state: 'confirmed' }]
    const enrollMachine = vi.fn(async () => ({
      credential: 'machine_secret',
      accountRefSalt: 'salt',
    }))
    const machineHeartbeat = vi.fn(async () => ({
      draining: false,
      repositories: [],
      sessionStates: answers,
    }))
    const api = { enrollMachine, machineHeartbeat } as unknown as DaemonApi
    const answered = vi.fn()
    const sessions = [{ session: 'agex_1', process: 'running', todos: null }]
    let open = false
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, {
      ...noT3Options,
      sessionStates: () =>
        open ? ({ sessions, answered } as never) : null,
    })

    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.lastCall).not.toHaveProperty(
      '2.sessionStates'
    )
    open = true
    await monitor.tick([], 0, true)

    expect(machineHeartbeat.mock.lastCall).toHaveProperty(
      '2.sessionStates',
      sessions
    )
    expect(answered).toHaveBeenCalledExactlyOnceWith(answers)

    // States that the server refuses stay out of the next heartbeat only.
    machineHeartbeat.mockRejectedValueOnce(
      new Error('Machine heartbeat: Invalid sessionStates.0.model: Too long')
    )
    await monitor.tick([], 0, true).catch(() => undefined)
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.lastCall).not.toHaveProperty(
      '2.sessionStates'
    )
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.lastCall).toHaveProperty(
      '2.sessionStates',
      sessions
    )
  })

  it('persists a private credential before enrollment, publishes the machine, and learns drain state', async () => {
    const dir = await home()
    const enrollMachine = vi.fn(async (_input, credential) => {
      const saved = JSON.parse(
        await readFile(join(dir, '.876/machine-credential.json'), 'utf8')
      )
      expect(saved.credential).toBe(credential)
      return { machineId: 'machine', credential }
    })
    const machineHeartbeat = vi
      .fn()
      .mockResolvedValue({ draining: true, repositories: [] })
    const api = { enrollMachine, machineHeartbeat } as unknown as DaemonApi
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, noT3Options)
    await monitor.tick()
    expect(
      (await stat(join(dir, '.876/machine-credential.json'))).mode & 0o777
    ).toBe(0o600)
    expect(machineHeartbeat).toHaveBeenCalledWith(
      'machine',
      expect.any(String),
      expect.objectContaining({
        sampledAt: 1000, snapshot: sample,
        facts: expect.objectContaining({ ...facts, installedTools: [], installedToolsSampledAt: expect.any(Number) }),
      })
    )
    expect(monitor.isDraining).toBe(true)
    await monitor.tick()
    expect(machineHeartbeat).toHaveBeenCalledOnce()
    await monitor.tick([], 0, true)
    expect(machineHeartbeat).toHaveBeenCalledTimes(2)
    const restarted = new MachineMonitor(dir, 'machine', () => api, undefined, noT3Options)
    await restarted.tick()
    expect(enrollMachine.mock.calls[1]![1]).toBe(
      enrollMachine.mock.calls[0]![1]
    )
  })
  it('reports uncommitted checkouts on change only, attributed by the observed processes, and passes on the claims marker', async () => {
    const dir = await home()
    const report = {
      checkout: 'chk1',
      repository: 'github.com/acme/repo',
      branch: 'main',
      executionId: 'ex_a',
      paths: ['a.ts'],
    }
    let current = [report]
    const checkouts = vi.fn(async () => current)
    const onClaimsVersion = vi.fn()
    const machineHeartbeat = vi
      .fn()
      .mockResolvedValue({ draining: false, repositories: [], claimsVersion: 'v7' })
    const api = {
      enrollMachine: async (_input: unknown, credential: string) => ({ machineId: 'machine', credential }),
      machineHeartbeat,
    } as unknown as DaemonApi
    const observer = {
      scan: async () => ({ changed: false, processes: [{ cwd: '/repo', executionId: 'ex_a' }] }),
      sentSet: vi.fn(),
    }
    const monitor = new MachineMonitor(dir, 'machine', () => api, observer as never, {
      ...noT3Options,
      checkouts,
      onClaimsVersion,
    })
    await monitor.tick([], 0, true)
    expect(checkouts).toHaveBeenCalledWith([{ cwd: '/repo', executionId: 'ex_a' }])
    expect(machineHeartbeat.mock.calls[0]![2]).toMatchObject({ checkouts: [report] })
    expect(onClaimsVersion).toHaveBeenCalledWith('v7')
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.calls[1]![2]).not.toHaveProperty('checkouts')
    current = []
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.calls[2]![2]).toMatchObject({ checkouts: [] })
  })
  it('reports the process list unknown after two failed scans, and names them in the status', async () => {
    const dir = await home()
    const machineHeartbeat = vi
      .fn()
      .mockResolvedValue({ draining: false, repositories: [] })
    const api = {
      enrollMachine: async (_input: unknown, credential: string) => ({ machineId: 'machine', credential }),
      machineHeartbeat,
    } as unknown as DaemonApi
    let broken = false
    const observer = new ProcessObserver({
      homeDir: dir,
      read: async () => {
        if (broken) throw new Error('ps timed out')
        return new Map()
      },
    })
    const monitor = new MachineMonitor(dir, 'machine', () => api, observer, noT3Options)
    const beat = async () => {
      await monitor.tick([], 0, true)
      return machineHeartbeat.mock.lastCall![2] as { processes?: unknown[] | null }
    }
    expect((await beat()).processes).toEqual([])
    broken = true
    expect(await beat()).not.toHaveProperty('processes')
    expect((await beat()).processes).toBeNull()
    expect(monitor.heartbeatStatus.error).toContain('ps timed out')
    expect(await beat()).not.toHaveProperty('processes')
    broken = false
    expect((await beat()).processes).toEqual([])
    expect(monitor.heartbeatStatus.error).toBeNull()
  })
  it('retries an offline enrollment with the same identity and token', async () => {
    const dir = await home()
    const enrollMachine = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async (_input, credential) => ({
        machineId: 'machine',
        credential,
      }))
    const api = {
      enrollMachine,
      machineHeartbeat: vi
        .fn()
        .mockResolvedValue({ draining: false, repositories: [] }),
    } as unknown as DaemonApi
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, noT3Options)
    await expect(monitor.tick()).rejects.toThrow('offline')
    await monitor.tick()
    expect(enrollMachine.mock.calls[0]![1]).toBe(
      enrollMachine.mock.calls[1]![1]
    )
  })
  it('refuses managed launches before journaling anything while draining', async () => {
    const tick = vi.fn().mockResolvedValue(undefined),
      append = vi.fn()
    const engine = new Engine({
      homeDir: '/synthetic',
      paths: {} as never,
      machineId: 'machine',
      state: emptyState(),
      journal: { append } as never,
      outbox: {} as never,
      api: () => null,
      log: vi.fn(),
      machine: { tick, isDraining: true },
    })
    await expect(
      engine.launch({
        executionId: 'execution',
        cwd: '/synthetic',
        command: ['node'],
        env: {},
      })
    ).rejects.toThrow('Machine is draining')
    expect(append).not.toHaveBeenCalled()
    await engine.admitQueued()
    expect(engine.processes()).toEqual([])
  })
  it('forwards optional heavy-state provider output to sampler and fails open on error', async () => {
    const dir = await home()
    const heavyState = {
      entries: [
        {
          key: 'tsc:apps-api',
          class: 'check' as const,
          provenance: 'guarded' as const,
          who: 'orchestrator (exe_1 / run_1)',
          startedAt: 950,
          rssMb: 2048,
          peakMb: 2048,
          pidStart: '41822:98765',
        },
      ],
      waiters: [],
      memAvailableMb: 2048,
      availableMemoryBytes: 2048 * 1024 * 1024,
      memoryPressure: 4,
    }
    const heavyProvider = vi
      .fn()
      .mockResolvedValueOnce(heavyState)
      .mockRejectedValueOnce(new Error('proc scan error'))
    const api = {
      enrollMachine: vi.fn(async (_input, credential) => ({
        machineId: 'machine',
        credential,
      })),
      machineHeartbeat: vi
        .fn()
        .mockResolvedValue({ draining: false, repositories: [] }),
    } as unknown as DaemonApi
    const monitor = new MachineMonitor(
      dir,
      'machine',
      () => api,
      undefined,
      { ...noT3Options, heavy: heavyProvider }
    )
    const slots = { workers: 2, maxWorkers: 3 }
    await monitor.tick(['exec_1'], 1, true, slots)
    expect(sampleSpy).toHaveBeenCalledWith(['exec_1'], 1, heavyState, slots)
    await monitor.tick([], 0, true)
    expect(sampleSpy).toHaveBeenLastCalledWith([], 0, null, slots)
  })

  it('sends heavy statistics when they change, at most every ten minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const dir = await home()
      const stats = (waitMinutes: number, computedAt: number) => ({
        sinceDays: 7,
        computedAt,
        keys: [],
        cannotFit: [],
        daily: [],
        totals: { waitMinutes },
      })
      const heavyStats = vi
        .fn()
        .mockReturnValueOnce(stats(1, 100))
        .mockReturnValueOnce(stats(1, 200))
        .mockReturnValueOnce(stats(2, 300))
      const machineHeartbeat = vi
        .fn()
        .mockResolvedValue({ draining: false, repositories: [] })
      const api = {
        enrollMachine: vi.fn(async (_input, credential) => ({
          machineId: 'machine',
          credential,
        })),
        machineHeartbeat,
      } as unknown as DaemonApi
      const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, {
        ...noT3Options,
        heavyStats,
      })
      await monitor.tick([], 0, true)
      expect(machineHeartbeat.mock.calls[0]![2]).toMatchObject({
        heavyStats: stats(1, 100),
      })
      // Inside the interval the provider is not read and nothing is sent.
      await monitor.tick([], 0, true)
      expect(heavyStats).toHaveBeenCalledTimes(1)
      expect(machineHeartbeat.mock.calls[1]![2]).not.toHaveProperty(
        'heavyStats'
      )
      // After the interval an unchanged result (only the clock differs) is not resent.
      vi.setSystemTime(Date.now() + 11 * 60_000)
      await monitor.tick([], 0, true)
      expect(heavyStats).toHaveBeenCalledTimes(2)
      expect(machineHeartbeat.mock.calls[2]![2]).not.toHaveProperty(
        'heavyStats'
      )
      // A real change is sent.
      vi.setSystemTime(Date.now() + 11 * 60_000)
      await monitor.tick([], 0, true)
      expect(machineHeartbeat.mock.calls[3]![2]).toMatchObject({
        heavyStats: stats(2, 300),
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('probes T3 metadata on enrollment and heartbeat changes, warns once on untested versions, and forwards accepted T3 executions', async () => {
    const dir = await home()
    const enrollMachine = vi.fn(async (_input, credential) => ({
      machineId: 'machine',
      credential,
    }))
    const accepted = [
      {
        executionId: 'agex_done',
        organizationId: 'org_1',
        threadRef: 'thread_9',
        runRef: 'run_9',
        environmentUrl: 'http://127.0.0.1:3773',
      },
    ]
    const machineHeartbeat = vi
      .fn()
      .mockResolvedValueOnce({
        draining: false,
        repositories: [],
        acceptedT3Executions: accepted,
      })
      .mockResolvedValueOnce({ draining: false, repositories: [] })
      .mockResolvedValueOnce({ draining: false, repositories: [] })
    const log = vi.fn()
    const onAccepted = vi.fn(async () => {
      throw new Error('t3 offline')
    })
    let currentProbe: T3ProbeResult = {
      t3EnvironmentId: 'env_1',
      t3Version: '0.2.0',
      t3LinkedEnvironments: [{ id: 'env_1', status: 'online' }],
    }
    const api = { enrollMachine, machineHeartbeat } as unknown as DaemonApi
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, {
      log,
      probeT3: async () => currentProbe,
      probeInstalledTools: async () => [],
      onAcceptedT3Executions: onAccepted,
    })

    await monitor.tick()
    expect(enrollMachine).toHaveBeenCalledWith(
      expect.objectContaining({
        facts: expect.objectContaining({
          t3EnvironmentId: 'env_1',
          t3Version: '0.2.0',
          t3LinkedEnvironments: [{ id: 'env_1', status: 'online' }],
        }),
      }),
      expect.any(String)
    )
    expect(machineHeartbeat).toHaveBeenNthCalledWith(
      1,
      'machine',
      expect.any(String),
      expect.objectContaining({
        t3EnvironmentId: 'env_1',
        t3Version: '0.2.0',
        t3LinkedEnvironments: [{ id: 'env_1', status: 'online' }],
      })
    )
    expect(onAccepted).toHaveBeenCalledWith(accepted)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('0.2.0'))
    expect(log).toHaveBeenCalledWith(expect.stringContaining('t3 offline'))

    // Unchanged T3 metadata stays omitted on subsequent heartbeats; same version does not warn twice.
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.calls[1]![2]).not.toHaveProperty('t3Version')
    expect(log).toHaveBeenCalledTimes(2)

    // Updated T3 metadata is published on heartbeat change.
    currentProbe = {
      t3EnvironmentId: 'env_1',
      t3Version: '0.2.0',
      t3LinkedEnvironments: [
        { id: 'env_1', status: 'online' },
        { id: 'env_2', url: 'https://peer.example', status: 'connected' },
      ],
    }
    await monitor.tick([], 0, true)
    expect(machineHeartbeat.mock.calls[2]![2]).toMatchObject({
      t3EnvironmentId: 'env_1',
      t3LinkedEnvironments: currentProbe.t3LinkedEnvironments,
    })
  })

  it('persists accountRefSalt from enrollment and notifies onEnrolled', async () => {
    const dir = await home()
    const onEnrolled = vi.fn()
    const enrollMachine = vi.fn(async (_input, credential) => ({
      machineId: 'machine',
      credential,
      accountRefSalt: 'tenant_salt_synthetic_123',
    }))
    const api = {
      enrollMachine,
      machineHeartbeat: vi.fn().mockResolvedValue({ draining: false, repositories: [] }),
    } as unknown as DaemonApi
    const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, {
      ...noT3Options,
      onEnrolled,
    })
    await monitor.tick()
    expect(monitor.accountRefSalt).toBe('tenant_salt_synthetic_123')
    expect(onEnrolled).toHaveBeenCalledWith(
      expect.objectContaining({
        machineId: 'machine',
        accountRefSalt: 'tenant_salt_synthetic_123',
      })
    )
    const saved = JSON.parse(
      await readFile(join(dir, '.876/machine-credential.json'), 'utf8')
    )
    expect(saved.accountRefSalt).toBe('tenant_salt_synthetic_123')
  })

  it('caches installed tool probes for 1 hour and publishes a fresh inventory observation on each scan', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const dir = await home()
      const claude = {
        harnessKey: 'claude-code',
        binary: 'claude',
        path: '/usr/local/bin/claude',
        version: '2.1.10',
      }
      const codex = {
        harnessKey: 'codex-cli',
        binary: 'codex',
        path: '/usr/local/bin/codex',
        version: '0.169.0',
      }
      const claudeUpgraded = { ...claude, version: '2.1.11' }
      const probeTools = vi
        .fn()
        // Returned unsorted on first probe; monitor must sort before publishing.
        .mockResolvedValueOnce([codex, claude])
        // After 1 hour, identical tools in a different order: refresh last-seen data.
        .mockResolvedValueOnce([claude, codex])
        // After another hour, version changed: must publish facts.
        .mockResolvedValueOnce([claudeUpgraded, codex])
        // After another hour, all tools removed: must publish empty installedTools.
        .mockResolvedValueOnce([])
      const enrollMachine = vi.fn(async (_input, credential) => ({
        machineId: 'machine',
        credential,
      }))
      const machineHeartbeat = vi
        .fn()
        .mockResolvedValue({ draining: false, repositories: [] })
      const api = { enrollMachine, machineHeartbeat } as unknown as DaemonApi
      const monitor = new MachineMonitor(dir, 'machine', () => api, undefined, {
        ...noT3Options,
        probeInstalledTools: probeTools,
      })

      await monitor.tick([], 0, true)
      expect(probeTools).toHaveBeenCalledTimes(1)
      expect(enrollMachine).toHaveBeenCalledWith(
        expect.objectContaining({
          facts: expect.objectContaining({ installedTools: [claude, codex] }),
        }),
        expect.any(String)
      )
      expect(machineHeartbeat.mock.calls[0]![2]).toMatchObject({
        facts: expect.objectContaining({ installedTools: [claude, codex] }),
      })

      // Within 1 hour: cache hit, probe is not re-run and facts are not re-sent.
      vi.setSystemTime(Date.now() + 30 * 60_000)
      await monitor.tick([], 0, true)
      expect(probeTools).toHaveBeenCalledTimes(1)
      expect(machineHeartbeat.mock.calls[1]![2]).not.toHaveProperty('facts')

      // After 1 hour: probe re-runs and updates the observation time even if tools are unchanged.
      vi.setSystemTime(Date.now() + 31 * 60_000)
      await monitor.tick([], 0, true)
      expect(probeTools).toHaveBeenCalledTimes(2)
      expect(machineHeartbeat.mock.calls[2]![2]).toMatchObject({
        facts: { installedTools: [claude, codex], installedToolsSampledAt: Math.floor(Date.now() / 1000) },
      })

      // After another hour: changed tool version triggers facts publish.
      vi.setSystemTime(Date.now() + 61 * 60_000)
      await monitor.tick([], 0, true)
      expect(probeTools).toHaveBeenCalledTimes(3)
      expect(machineHeartbeat.mock.calls[3]![2]).toMatchObject({
        facts: expect.objectContaining({
          installedTools: [claudeUpgraded, codex],
        }),
      })

      // After another hour: removing all tools publishes empty installedTools to clear server state.
      vi.setSystemTime(Date.now() + 61 * 60_000)
      await monitor.tick([], 0, true)
      expect(probeTools).toHaveBeenCalledTimes(4)
      expect(machineHeartbeat.mock.calls[4]![2]).toMatchObject({
        facts: expect.objectContaining({ installedTools: [] }),
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
