import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CREDENTIAL_PATHS,
  MachineSampler,
  MachineInventory,
  MACHINE_TOOLS,
  cpuUtilization,
  credentialInventory,
  machineId,
  meaningfulChange,
  meminfoValue,
  pressure,
  readMachineId,
  toolVersion,
  warmCheckouts,
} from './machine.js'
import type { MachineSnapshot } from '@876/projects'

const directories: string[] = []
afterEach(async () => {
  for (const dir of directories.splice(0))
    await rm(dir, { recursive: true, force: true })
})
function sample(overrides: Partial<MachineSnapshot> = {}): MachineSnapshot {
  return {
    sampledAt: 1000,
    cpuUtilization: 0.1,
    freeMemoryBytes: 1000,
    availableMemoryBytes: 4000,
    totalMemoryBytes: 10000,
    loadAverage: [0, 0, 0],
    swapTotalBytes: 0,
    swapFreeBytes: 0,
    cpuPressure: 0,
    memoryPressure: 0,
    diskTotalBytes: 10000,
    diskFreeBytes: 6000,
    processIds: [],
    queuedCount: 0,
    ...overrides,
  }
}

describe('daemon machine identity and sampling', () => {
  it('persists one random identity with private permissions', async () => {
    const home = await mkdtemp(join(tmpdir(), '876-machine-'))
    directories.push(home)
    const id = await machineId(home)
    expect(await machineId(home)).toBe(id)
    expect(id).toMatch(/^[a-f\d-]{36}$/)
    expect((await stat(join(home, '.876/machine-id'))).mode & 0o777).toBe(0o600)
    expect((await readFile(join(home, '.876/machine-id'), 'utf8')).trim()).toBe(
      id
    )
  })
  it('rejects a corrupt identity instead of silently splitting history', async () => {
    const home = await mkdtemp(join(tmpdir(), '876-machine-'))
    directories.push(home)
    await mkdir(join(home, '.876'))
    await writeFile(join(home, '.876/machine-id'), '')
    await expect(machineId(home)).rejects.toThrow('Invalid ~/.876/machine-id')
  })
  it('uses CPU deltas and tolerates unavailable samples', () => {
    const times = { user: 10, nice: 0, sys: 10, idle: 80, irq: 0 }
    expect(cpuUtilization([], [times])).toBeNull()
    expect(cpuUtilization([times], [{ ...times, user: 30, idle: 100 }])).toBe(
      0.5
    )
    expect(cpuUtilization([times], [times])).toBeNull()
    expect(
      meminfoValue('MemAvailable: 123 kB\nSwapTotal: 0 kB', 'MemAvailable')
    ).toBe(125952)
    expect(meminfoValue('', 'MemAvailable')).toBeNull()
    expect(pressure('some avg10=12.34 avg60=0.01 total=40')).toBe(12.34)
    expect(pressure('full avg10=1.00')).toBeNull()
  })
  it('publishes memory/pressure/queue/process changes and at least every ten minutes', () => {
    const sampler = new MachineSampler('/synthetic')
    expect(sampler.shouldPublish(sample())).toBe(true)
    sampler.publishedSnapshot(sample())
    expect(
      sampler.shouldPublish(
        sample({ sampledAt: 1059, availableMemoryBytes: 4900 })
      )
    ).toBe(false)
    for (const patch of [
      { availableMemoryBytes: 5000 },
      { cpuPressure: 10 },
      { memoryPressure: 10 },
      { queuedCount: 1 },
      { processIds: ['exec:a'] },
      {
        heavy: {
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
          memoryPressure: 0,
        },
      },
    ])
      expect(meaningfulChange(sample(), sample(patch))).toBe(true)
    expect(sampler.shouldPublish(sample({ sampledAt: 1600 }))).toBe(true)
  })
  it('samples heavy entries/waiters with procfs fallbacks and triggers publish only when heavy entries or waiters change', async () => {
    const heavyA = {
      entries: [
        {
          key: 'tsc:apps-api',
          class: 'check' as const,
          provenance: 'guarded' as const,
          who: 'orchestrator (exe_1 / run_1)',
          startedAt: 950,
          rssMb: 2048,
          peakMb: 2200,
          pidStart: '41822:98765',
        },
      ],
      waiters: [
        {
          key: 'vitest:cli',
          class: 'test' as const,
          position: 1,
          who: 'worker (exe_2 / run_1)',
          waitedMs: 5000,
          behindKey: 'tsc:apps-api',
        },
      ],
    }
    const sampler = new MachineSampler('/synthetic', () => 1_000_000)
    const sampledWithHeavy = await sampler.sample(['exec:1'], 1, heavyA)
    expect(sampledWithHeavy.heavy).toEqual({
      entries: heavyA.entries,
      waiters: heavyA.waiters,
      learnedLimits: [],
      memAvailableMb: Math.floor(
        sampledWithHeavy.availableMemoryBytes / 1024 / 1024
      ),
      availableMemoryBytes: sampledWithHeavy.availableMemoryBytes,
      memoryPressure: sampledWithHeavy.memoryPressure,
    })

    const baseHeavySnapshot = {
      ...heavyA,
      learnedLimits: [],
      memAvailableMb: 2048,
      availableMemoryBytes: 2048 * 1024 * 1024,
      memoryPressure: 0,
    }
    const baseSample = sample({ heavy: baseHeavySnapshot })
    sampler.publishedSnapshot(baseSample)
    const sameIdentityDifferentWaitedMs = sample({
      sampledAt: 1030,
      heavy: {
        ...baseHeavySnapshot,
        waiters: [{ ...heavyA.waiters[0]!, waitedMs: 25_000 }],
      },
    })
    expect(meaningfulChange(baseSample, sameIdentityDifferentWaitedMs)).toBe(
      false
    )
    expect(sampler.shouldPublish(sameIdentityDifferentWaitedMs)).toBe(false)

    const waiterClearedSample = sample({
      sampledAt: 1031,
      queuedCount: 0,
      heavy: {
        ...baseHeavySnapshot,
        waiters: [],
      },
    })
    expect(meaningfulChange(baseSample, waiterClearedSample)).toBe(true)
    expect(sampler.shouldPublish(waiterClearedSample)).toBe(true)

    const learnedLimitsChanged = sample({
      sampledAt: 1032,
      heavy: {
        ...baseHeavySnapshot,
        learnedLimits: [
          'projects:build needs 7.2 GB; this machine has 8.0 GB',
        ],
      },
    })
    expect(meaningfulChange(baseSample, learnedLimitsChanged)).toBe(true)
    expect(sampler.shouldPublish(learnedLimitsChanged)).toBe(true)

    const sampledDefaultHeavy = await sampler.sample()
    expect(sampledDefaultHeavy.heavy).toEqual({
      entries: [],
      waiters: [],
      learnedLimits: [],
      memAvailableMb: Math.floor(
        sampledDefaultHeavy.availableMemoryBytes / 1024 / 1024
      ),
      availableMemoryBytes: sampledDefaultHeavy.availableMemoryBytes,
      memoryPressure: sampledDefaultHeavy.memoryPressure,
    })
  })
  it('inventories only file presence and modification time', async () => {
    const home = await mkdtemp(join(tmpdir(), '876-machine-'))
    directories.push(home)
    await mkdir(join(home, '.codex'))
    await writeFile(
      join(home, '.codex/auth.json'),
      'synthetic-secret-do-not-read'
    )
    const result = await credentialInventory(home)
    expect(result).toHaveLength(CREDENTIAL_PATHS.length)
    expect(
      result.find((file) => file.path.endsWith('.codex/auth.json'))
    ).toEqual({
      path: join(home, '.codex/auth.json'),
      exists: true,
      mtime: expect.any(Number),
    })
    expect(JSON.stringify(result)).not.toContain('synthetic-secret')
    expect(
      result.every(
        (file) => Object.keys(file).sort().join(',') === 'exists,mtime,path'
      )
    ).toBe(true)
  })
  it('handles missing tools without exposing command errors', async () => {
    expect(await toolVersion('876-test-nonexistent-command')).toBeNull()
  })
  it('refreshes tool probes and account models after six hours', async () => {
    const home = await mkdtemp(join(tmpdir(), '876-machine-'))
    directories.push(home)
    let now = 1_000_000
    const probe = vi.fn().mockResolvedValue('synthetic 1.0')
    const models = [{ accountRef: 'acct-ref', harnessKey: 'codex', models: ['gpt-6-luna'] }]
    const readAccountModels = vi.fn(async () => models)
    const inventory = new MachineInventory(home, [], () => now, probe, readAccountModels)
    const first = await inventory.collect([])
    expect(first.tools).toHaveLength(MACHINE_TOOLS.length)
    expect(first.accountModels).toEqual(models)
    now += 6 * 3_600_000 - 1
    await inventory.collect([])
    expect(probe).toHaveBeenCalledTimes(MACHINE_TOOLS.length)
    expect(readAccountModels).toHaveBeenCalledTimes(1)
    now += 1
    await inventory.collect([])
    expect(probe).toHaveBeenCalledTimes(MACHINE_TOOLS.length * 2)
    expect(readAccountModels).toHaveBeenCalledTimes(2)
  })
  it('reports registered warm checkouts, including dirty state and detached HEAD', async () => {
    const root = await mkdtemp(join(tmpdir(), '876-machine-checkout-'))
    directories.push(root)
    const path = join(root, 'registered')
    await mkdir(path)
    const exec = promisify(execFile)
    const git = (args: string[]) =>
      exec('git', args, { cwd: path, timeout: 5000 })
    await git(['init', '-b', 'fixture'])
    await git([
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      'commit',
      '--allow-empty',
      '-m',
      'fixture',
    ])
    await git([
      'remote',
      'add',
      'origin',
      'https://example.test/team/registered.git',
    ])
    const repositories = [
      { id: 'repository', url: 'https://example.test/team/registered' },
    ]
    const clean = await warmCheckouts([root], repositories)
    expect(clean).toEqual([
      {
        path,
        repositoryId: 'repository',
        branch: 'fixture',
        head: expect.stringMatching(/^[a-f\d]{40}$/),
        dirty: false,
        nodeModules: false,
      },
    ])
    await git(['checkout', '--detach'])
    await mkdir(join(path, 'node_modules'))
    await writeFile(join(path, 'changed.txt'), 'synthetic')
    expect(await warmCheckouts([root], repositories)).toEqual([
      expect.objectContaining({ branch: null, dirty: true, nodeModules: true }),
    ])
    expect(await warmCheckouts([root], [])).toEqual([])
  })

  it('reads machine-id only when present without creating it', async () => {
    const home = await mkdtemp(join(tmpdir(), '876-machine-read-'))
    directories.push(home)
    expect(await readMachineId(home)).toBeNull()
    const created = await machineId(home)
    expect(await readMachineId(home)).toBe(created)
  })
})
