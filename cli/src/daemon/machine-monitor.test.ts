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

const dirs: string[] = []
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
    const monitor = new MachineMonitor(dir, 'machine', () => api)
    await monitor.tick()
    expect(
      (await stat(join(dir, '.876/machine-credential.json'))).mode & 0o777
    ).toBe(0o600)
    expect(machineHeartbeat).toHaveBeenCalledWith(
      'machine',
      expect.any(String),
      expect.objectContaining({ sampledAt: 1000, snapshot: sample, facts })
    )
    expect(monitor.isDraining).toBe(true)
    await monitor.tick()
    expect(machineHeartbeat).toHaveBeenCalledOnce()
    await monitor.tick([], 0, true)
    expect(machineHeartbeat).toHaveBeenCalledTimes(2)
    const restarted = new MachineMonitor(dir, 'machine', () => api)
    await restarted.tick()
    expect(enrollMachine.mock.calls[1]![1]).toBe(
      enrollMachine.mock.calls[0]![1]
    )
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
    const monitor = new MachineMonitor(dir, 'machine', () => api)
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
      heavyProvider
    )
    await monitor.tick(['exec_1'], 1, true)
    expect(sampleSpy).toHaveBeenCalledWith(['exec_1'], 1, heavyState)
    await monitor.tick([], 0, true)
    expect(sampleSpy).toHaveBeenLastCalledWith([], 0, null)
  })
})
