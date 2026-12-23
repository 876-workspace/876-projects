import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  HeavyRequest,
  HeavyVerifyResult,
} from '@876/projects/agent-daemon'

import { Costs } from './costs.js'
import { ProcScanner, type ProcScanResult } from './proc-scan.js'
import {
  HeavyQueue,
  computeRetryAfterSec,
  decideHeavyAdmission,
  heavyClassRank,
  heavyPriority,
  type Capacity,
} from './queue.js'

const tempDirs: string[] = []

function request(overrides: Partial<HeavyRequest> = {}): HeavyRequest {
  return {
    jobClass: 'test',
    key: 'projects:test',
    ownerPid: 123,
    ownerStartTime: '12345',
    executionId: 'exec_worker',
    who: 'exec_worker',
    ...overrides,
  }
}

function setup(extra: Partial<ConstructorParameters<typeof HeavyQueue>[0]> = {}) {
  let capacity: Capacity = { availableMb: 4000, totalMb: 4096, cores: 2, pressure: 0 }
  let now = 0
  const activity = vi.fn(
    async (_id: string, _text: string, _running: boolean): Promise<void> => {}
  )
  const alive = vi.fn(async () => true)
  const sample = vi.fn(async () => 1700)
  const costs = new Costs('/unused/costs.json', () => now)
  const record = vi.spyOn(costs, 'record').mockResolvedValue()
  vi.spyOn(costs, 'recordCandidate').mockResolvedValue()
  vi.spyOn(costs, 'flush').mockResolvedValue()
  const queue = new HeavyQueue({
    costs,
    machine: () => 'dev-host',
    capacity: extra.scanner ? undefined : async () => capacity,
    now: () => now,
    activity,
    alive,
    sample,
    ...extra,
  })
  return {
    queue,
    costs,
    activity,
    alive,
    sample,
    record,
    setCapacity: (value: Partial<Capacity>) => {
      capacity = { ...capacity, ...value }
    },
    setTime: (value: number) => {
      now = value
    },
  }
}

afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('heavy admission decision table', () => {
  it.each([
    [1, 1, false],
    [5, 2, false],
    [4, 1, true],
  ])('with %i cores and %i running, admitted=%s', (cores, running, admitted) => {
    expect(decideHeavyAdmission(cores, running).admit).toBe(admitted)
  })

  it('orders exclusive jobs, orchestrators, workers, background, and installs after ordinary classes', () => {
    expect(
      ['deploy', 'migrate'].map((jobClass) =>
        heavyPriority(request({ jobClass: jobClass as 'deploy' | 'migrate' }))
      )
    ).toEqual([0, 0])
    expect(heavyPriority(request({ role: 'orchestrator' }))).toBe(1)
    expect(heavyPriority(request())).toBe(2)
    expect(heavyPriority(request({ executionId: undefined }))).toBe(3)
    expect(heavyClassRank('check')).toBeLessThan(heavyClassRank('install'))
    expect(heavyClassRank('test')).toBeLessThan(heavyClassRank('install'))
    expect(heavyClassRank('build')).toBeLessThan(heavyClassRank('install'))
  })

  it('computes retry-after as holder p90 duration minus elapsed time rounded up with 60s minimum', () => {
    expect(computeRetryAfterSec(0, 10_000)).toBe(60)
    expect(computeRetryAfterSec(180_000, 30_000)).toBe(150)
    expect(computeRetryAfterSec(90_000, 85_000)).toBe(60)
    expect(computeRetryAfterSec(91_000, 0)).toBe(91)
  })
})

describe('HeavyQueue', () => {
  it('has active jobs while one runs or waits, and none once they finish', async () => {
    const { queue } = setup()
    expect(queue.hasActiveJobs()).toBe(false)
    const running = await queue.enqueue(request())
    const waiting = await queue.enqueue(request({ key: 'other:test' }))
    expect([running.state, waiting.state]).toEqual(['admitted', 'queued'])
    await queue.finish(running.id)
    expect(queue.hasActiveJobs()).toBe(true)
    await queue.finish(waiting.id)
    expect(queue.hasActiveJobs()).toBe(false)
  })

  it('admits ordinary work without waiting for an unreachable activity API', async () => {
    const { queue, activity } = setup()
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    activity.mockImplementationOnce(() => pending)
    try {
      expect((await queue.enqueue(request())).state).toBe('admitted')
    } finally {
      release()
      await queue.stop()
    }
  })

  it('serializes two jobs and updates activity when capacity is released', async () => {
    const { queue, activity } = setup()
    const first = await queue.enqueue(request())
    const second = await queue.enqueue(request({ key: 'console:typecheck' }))
    expect(first.state).toBe('admitted')
    expect(second).toMatchObject({
      state: 'queued',
      position: 1,
      reason: expect.stringContaining('behind projects:test'),
      holder: expect.objectContaining({ key: 'projects:test' }),
    })
    await queue.finish(first.id)
    expect(queue.status(second.id).state).toBe('admitted')
    expect(activity.mock.calls.map((call) => call[1])).toContain(
      'running console:typecheck (1.5 GB)'
    )
    await queue.stop()
  })

  it('lets higher priority work overtake pending work and sorts install after ordinary classes within a rank', async () => {
    const { queue, setTime, activity } = setup()
    const holder = await queue.enqueue(request({ key: 'holder' }))
    activity.mockClear()
    const workerInstall = await queue.enqueue(
      request({ jobClass: 'install', key: 'worker:install' })
    )
    const workerCheck = await queue.enqueue(
      request({ jobClass: 'check', key: 'worker:check' })
    )
    const orchestratorInstall = await queue.enqueue(
      request({ role: 'orchestrator', jobClass: 'install', key: 'orch:install' })
    )
    const orchestratorCheck = await queue.enqueue(
      request({ role: 'orchestrator', jobClass: 'check', key: 'orch:check' })
    )
    const deploy = await queue.enqueue(
      request({ jobClass: 'deploy', key: 'console:deploy' })
    )

    // Waits under 2 s write nothing
    expect(activity).not.toHaveBeenCalled()
    expect(queue.status(orchestratorCheck.id).position).toBe(2)
    expect(queue.status(orchestratorInstall.id).position).toBe(3)
    expect(queue.status(workerCheck.id).position).toBe(4)
    expect(queue.status(workerInstall.id).position).toBe(5)

    // Advance >= 2 s so waiting activity is written
    setTime(2000)
    await queue.tick()
    expect(activity.mock.calls.map((call) => call[1])).toContain(
      'waiting for capacity on dev-host: behind holder (exec_worker, 1.5 GB, 2s), 2nd in line'
    )

    await queue.finish(holder.id)
    expect(queue.status(deploy.id).state).toBe('admitted')
    await queue.finish(deploy.id)
    expect(queue.status(orchestratorCheck.id).state).toBe('admitted')
    await queue.finish(orchestratorCheck.id)
    expect(queue.status(orchestratorInstall.id).state).toBe('admitted')
    await queue.finish(orchestratorInstall.id)
    expect(queue.status(workerCheck.id).state).toBe('admitted')
    await queue.finish(workerCheck.id)
    expect(queue.status(workerInstall.id).state).toBe('admitted')
    await queue.stop()
  })

  it('keeps the separate non-verification concurrency policy under pressure', async () => {
    const { queue, setCapacity } = setup()
    setCapacity({ availableMb: 0, totalMb: 4096, cores: 4, pressure: 90 })
    const jobs = await Promise.all([
      queue.enqueue(request({ jobClass: 'build' })),
      queue.enqueue(request({ jobClass: 'build' })),
    ])
    await queue.tick()
    expect(jobs.map((job) => queue.status(job.id).state)).toEqual([
      'admitted',
      'admitted',
    ])
    await queue.stop()
  })

  it('keeps waiting for a slot beyond the former timeout', async () => {
    const { queue, setTime } = setup()
    const first = await queue.enqueue(request({ key: 'first', jobClass: 'build' }))
    const second = await queue.enqueue(request({ key: 'second', jobClass: 'build' }))
    setTime(24 * 60 * 60_000)
    await queue.tick()
    expect(queue.status(second.id)).toMatchObject({
      state: 'queued',
      reason: expect.stringContaining('1 heavy jobs running (limit 1)'),
    })
    await queue.finish(first.id)
    expect(queue.status(second.id).state).toBe('admitted')
    await queue.stop()
  })

  it('reaps dead clients by pid/start identity and learns the process tree peak and duration', async () => {
    const { queue, alive, sample, record, setTime } = setup()
    const job = await queue.enqueue(request())
    await queue.started(job.id, 200, '54321')
    setTime(2000)
    await queue.tick()
    expect(sample).toHaveBeenCalledWith(200, '54321')
    setTime(2500)
    await queue.tick()
    expect(sample).toHaveBeenCalledTimes(1)
    alive.mockResolvedValue(false)
    await queue.tick()
    expect(queue.status(job.id).state).toBe('failed')
    expect(record).toHaveBeenCalledWith('projects:test', 1700, 4096, 2500)
    await queue.stop()
  })

  it('counts busy-heavy observed trees toward concurrency cap, matches signatures, and clears gone holders by pid+startTime', async () => {
    let scanResult: ProcScanResult = {
      sampledAt: 0,
      memAvailableMb: 6000,
      totalMemoryMb: 8192,
      cores: 2,
      memoryPressure: 5,
      busyTrees: [
        {
          pid: 901,
          startTime: '7001',
          key: 'observed:cargo:build',
          command: 'cargo build --release',
          argv: ['cargo', 'build', '--release'],
          rssMb: 2048,
          cpuCores: 1.4,
          startedAt: 0,
          who: 'codex-2',
        },
      ],
      treeRssMb: () => 0,
    }
    const scanner = new ProcScanner()
    vi.spyOn(scanner, 'scan').mockImplementation(async () => scanResult)
    const { queue, costs, setTime } = setup({
      scanner,
      matchSignature: (argv) =>
        argv[0] === 'tsc' ? { jobClass: 'check', key: 'repo:typecheck' } : null,
    })

    // Seed p90 duration = 180s for observed holder key
    vi.spyOn(costs, 'durationMs').mockImplementation((key) =>
      key === 'observed:cargo:build' ? 180_000 : 0
    )

    setTime(30_000)
    const waiter = await queue.enqueue(request({ key: 'projects:test' }))
    expect(waiter).toMatchObject({
      state: 'queued',
      position: 1,
      machine: 'dev-host',
      retryAfterSec: 150,
      holder: {
        pid: 901,
        startTime: '7001',
        key: 'observed:cargo:build',
        provenance: 'observed',
        rssMb: 2048,
        who: 'codex-2',
      },
    })
    expect(costs.recordCandidate).toHaveBeenCalledWith('observed:cargo:build', 8192)

    const checkBusy = await queue.check()
    expect(checkBusy).toMatchObject({
      machine: 'dev-host',
      busy: true,
      concurrencyCap: 1,
      retryAfterSec: 150,
      observed: [expect.objectContaining({ pid: 901, key: 'observed:cargo:build' })],
      queued: [expect.objectContaining({ key: 'projects:test', position: 1 })],
    })
    expect(queue.liveSnapshot().entries).toHaveLength(1)

    // PID reuse with same PID 901 but new startTime 8888 running matched signature tsc
    setTime(45_000)
    scanResult = {
      ...scanResult,
      busyTrees: [
        {
          pid: 901,
          startTime: '8888',
          key: 'observed:tsc',
          command: 'tsc --noEmit',
          argv: ['tsc', '--noEmit'],
          rssMb: 1500,
          cpuCores: 1.0,
          startedAt: 40_000,
          who: 'exec_other',
        },
      ],
    }
    await queue.tick()
    expect(queue.status(waiter.id).holder).toMatchObject({
      pid: 901,
      startTime: '8888',
      key: 'repo:typecheck',
      jobClass: 'check',
    })
    // Matched signature does NOT record an observed: candidate
    expect(costs.recordCandidate).toHaveBeenCalledTimes(1)

    // Observed process exits (or only an idle 1.5 GB process remains -> busyTrees = [])
    setTime(50_000)
    scanResult = { ...scanResult, busyTrees: [] }
    await queue.tick()
    expect(queue.status(waiter.id).state).toBe('admitted')
    const checkFree = await queue.check()
    expect(checkFree.busy).toBe(true) // because waiter is now occupying the 1 slot
    await queue.finish(waiter.id)
    const checkIdle = await queue.check()
    expect(checkIdle.busy).toBe(false)
    await queue.stop()
  })

  it('persists wait minutes into Costs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'eight76-queue-costs-'))
    tempDirs.push(dir)
    const file = join(dir, 'costs.json')
    let now = Date.UTC(2026, 4, 15, 10, 0, 0)
    const costs = new Costs(file, () => now)
    await costs.load()
    const queue = new HeavyQueue({
      costs,
      machine: () => 'box',
      capacity: async () => ({ availableMb: 4096, totalMb: 8192, cores: 2, pressure: 90 }),
      alive: async () => true,
      now: () => now,
    })

    const first = await queue.enqueue(request({ key: 'first' }))
    const job = await queue.enqueue(request())
    expect(job.state).toBe('queued')
    now += 60_000
    await queue.finish(first.id)
    expect(queue.status(job.id).state).toBe('admitted')
    await queue.stop()

    const reloaded = new Costs(file, () => now)
    await reloaded.load()
    const stats = reloaded.stats(7)
    expect(stats.totals.waitMs).toBe(60_000)
    await queue.stop()
  })

  it('reports measured costs that exceed total memory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'eight76-queue-limits-'))
    tempDirs.push(dir)
    const now = Date.UTC(2026, 4, 15, 10, 0, 0)
    const costs = new Costs(join(dir, 'costs.json'), () => now)
    await costs.record('projects:build', 9216, 8192, 12_000)
    await costs.record('projects:test', 1200, 8192, 5_000)
    const queue = new HeavyQueue({
      costs,
      machine: () => 'box',
      capacity: async () => ({ availableMb: 4096, totalMb: 8192, cores: 4, pressure: 0 }),
      alive: async () => true,
      now: () => now,
    })

    await queue.tick()
    expect(queue.liveSnapshot().learnedLimits).toEqual([
      'projects:build needs 9.0 GB; this machine has 8.0 GB',
    ])
    await queue.stop()
  })
})

describe('heavy check', () => {
  it('reports an idle machine as free at zero available memory and 90% pressure', async () => {
    const { queue, setCapacity } = setup()
    setCapacity({ availableMb: 0, pressure: 90 })
    expect(await queue.check({ jobClass: 'test' })).toMatchObject({
      busy: false,
      memAvailableMb: 0,
      memoryPressure: 90,
    })
    await queue.stop()
  })
})

describe('in-flight verification sharing', () => {
  const sampleResult = (overrides: Partial<HeavyVerifyResult> = {}): HeavyVerifyResult => ({
    exitCode: 0,
    durationMs: 4200,
    testCount: 12,
    failureCount: 0,
    outputDigest: 'abc123',
    verificationId: 'verif_1',
    status: 'passed',
    summary: '12 passed',
    startedAt: 1000,
    finishedAt: 5200,
    ...overrides,
  })

  it('coalesces matching (fingerprint, command) onto the leader and shares verificationId + verifyResult', async () => {
    const { queue, setTime } = setup()
    const leader = await queue.enqueue(
      request({
        key: 'cli:test',
        fingerprint: 'fp-1',
        command: 'pnpm --filter ./cli test',
        ownerPid: 101,
        who: 'exec_leader',
      })
    )
    expect(leader.state).toBe('admitted')
    expect(leader.shared).toBeUndefined()

    const waiter = await queue.enqueue(
      request({
        key: 'cli:test',
        fingerprint: 'fp-1',
        command: 'pnpm --filter ./cli test',
        ownerPid: 202,
        who: 'exec_waiter',
      })
    )
    expect(waiter.state).toBe('queued')
    expect(waiter.shared).toBe(true)
    expect(waiter.holder).toMatchObject({
      pid: 101,
      who: 'exec_leader',
      key: 'cli:test',
    })
    expect(waiter.verificationId).toBeUndefined()

    const accepted = await queue.started(leader.id, 1010, '999', 'verif_1')
    expect(accepted).toBe(true)

    await queue.tick()
    expect(queue.status(waiter.id)).toMatchObject({
      id: waiter.id,
      state: 'queued',
      shared: true,
      verificationId: 'verif_1',
      holder: expect.objectContaining({ pid: 1010, who: 'exec_leader' }),
    })

    setTime(5200)
    const verifyResult = sampleResult()
    await queue.finish(leader.id, false, verifyResult)

    expect(queue.status(waiter.id)).toEqual({
      id: waiter.id,
      state: 'completed',
      shared: true,
      machine: 'dev-host',
      verificationId: 'verif_1',
      verifyResult,
    })

    await queue.finish(waiter.id)
    expect(queue.status(waiter.id).state).toBe('completed')
    await queue.stop()
  })

  it('coalesces simultaneous concurrent enqueues so only one leader is admitted', async () => {
    const { queue } = setup()
    const [first, second] = await Promise.all([
      queue.enqueue(
        request({
          key: 'cli:test',
          fingerprint: 'fp-concurrent',
          command: 'vitest run',
          ownerPid: 111,
        })
      ),
      queue.enqueue(
        request({
          key: 'cli:test',
          fingerprint: 'fp-concurrent',
          command: 'vitest run',
          ownerPid: 222,
        })
      ),
    ])

    expect([first.state, second.state].sort()).toEqual(['admitted', 'queued'])
    const sharedStatus = first.state === 'queued' ? first : second
    expect(sharedStatus.shared).toBe(true)
    await queue.stop()
  })

  it('coalesces onto a queued leader and propagates admission -> verificationId -> completion', async () => {
    const { queue } = setup()
    const holder = await queue.enqueue(request({ key: 'holder' }))

    const leader = await queue.enqueue(
      request({
        key: 'cli:typecheck',
        fingerprint: 'fp-queued',
        command: 'tsc --noEmit',
        ownerPid: 301,
      })
    )
    expect(leader.state).toBe('queued')

    const waiter = await queue.enqueue(
      request({
        key: 'cli:typecheck',
        fingerprint: 'fp-queued',
        command: 'tsc --noEmit',
        ownerPid: 302,
      })
    )
    expect(waiter.state).toBe('queued')
    expect(waiter.shared).toBe(true)

    await queue.finish(holder.id)
    expect(queue.status(leader.id).state).toBe('admitted')
    expect(queue.status(waiter.id)).toMatchObject({
      state: 'queued',
      shared: true,
    })

    await queue.started(leader.id, 301, '12345', 'verif_queued')
    const failResult = sampleResult({
      verificationId: 'verif_queued',
      exitCode: 1,
      status: 'failed',
      failureCount: 2,
    })
    await queue.finish(leader.id, false, failResult)

    expect(queue.status(waiter.id)).toMatchObject({
      state: 'completed',
      shared: true,
      verificationId: 'verif_queued',
      verifyResult: failResult,
    })
    await queue.stop()
  })

  it('runs different fingerprints or different commands separately without coalescing', async () => {
    const { queue, setCapacity } = setup()
    setCapacity({ availableMb: 8192, totalMb: 16384, cores: 8, pressure: 0 })

    const first = await queue.enqueue(
      request({
        key: 'cli:test:a',
        fingerprint: 'fp-a',
        command: 'vitest run a',
        ownerPid: 10,
      })
    )
    const secondDifferentFp = await queue.enqueue(
      request({
        key: 'cli:test:b',
        fingerprint: 'fp-b',
        command: 'vitest run a',
        ownerPid: 11,
      })
    )
    const thirdDifferentCmd = await queue.enqueue(
      request({
        key: 'cli:test:c',
        fingerprint: 'fp-a',
        command: 'vitest run b',
        ownerPid: 12,
      })
    )

    expect(first.state).toBe('admitted')
    expect(secondDifferentFp.state).toBe('queued')
    expect(secondDifferentFp.shared).toBeUndefined()
    expect(thirdDifferentCmd.state).toBe('queued')
    expect(thirdDifferentCmd.shared).toBeUndefined()
    await queue.finish(first.id)
    expect(queue.status(secondDifferentFp.id).state).toBe('admitted')
    await queue.finish(secondDifferentFp.id)
    expect(queue.status(thirdDifferentCmd.id).state).toBe('admitted')
    await queue.stop()
  })

  it('retains settled waiter status for TTL then expires it on tick/read', async () => {
    const { queue, setTime } = setup({ completedTtlMs: 5000 })
    const leader = await queue.enqueue(
      request({ fingerprint: 'fp-ttl', command: 'pnpm test', ownerPid: 1 })
    )
    const waiter = await queue.enqueue(
      request({ fingerprint: 'fp-ttl', command: 'pnpm test', ownerPid: 2 })
    )

    setTime(1000)
    await queue.finish(leader.id, false, sampleResult({ verificationId: 'verif_ttl' }))
    setTime(5999)
    await queue.tick()
    expect(queue.status(waiter.id).state).toBe('completed')

    setTime(6000)
    await queue.tick()
    expect(queue.status(waiter.id)).toEqual({
      id: waiter.id,
      state: 'failed',
      reason: 'heavy job is no longer registered',
    })
    await queue.stop()
  })

  it('propagates an explicit deferral and verifyResult and unexpected leader exit to shared waiters', async () => {
    let leaderAlive = true
    const { queue } = setup({
      alive: async (pid) => (pid === 401 ? leaderAlive : true),
    })

    const leader = await queue.enqueue(
      request({
        fingerprint: 'fp-expire',
        command: 'pnpm test',
        ownerPid: 401,
      })
    )
    const waiter = await queue.enqueue(
      request({
        fingerprint: 'fp-expire',
        command: 'pnpm test',
        ownerPid: 402,
      })
    )

    const couldNotRun = sampleResult({
      exitCode: 75,
      status: 'could-not-run',
      verificationId: 'verif_75',
      summary: 'host busy',
    })
    await queue.finish(leader.id, true, couldNotRun)
    expect(queue.status(waiter.id)).toMatchObject({
      state: 'expired',
      shared: true,
      verificationId: 'verif_75',
      verifyResult: couldNotRun,
    })

    // Unexpected leader death marks active waiters failed
    const leader2 = await queue.enqueue(
      request({
        fingerprint: 'fp-die',
        command: 'pnpm test',
        ownerPid: 401,
      })
    )
    const waiter2 = await queue.enqueue(
      request({
        fingerprint: 'fp-die',
        command: 'pnpm test',
        ownerPid: 402,
      })
    )
    expect(leader2.state).toBe('admitted')
    leaderAlive = false
    await queue.tick()
    expect(queue.status(waiter2.id)).toMatchObject({
      state: 'failed',
      shared: true,
      reason: expect.stringMatching(/exited/i),
    })
    await queue.stop()
  })

  it('keeps a shared waiter queued until the leader completes', async () => {
    const { queue, setTime } = setup()
    const leader = await queue.enqueue(
      request({
        fingerprint: 'fp-waiter-timeout',
        command: 'pnpm test',
        ownerPid: 501,
      })
    )
    const shortWaiter = await queue.enqueue(
      request({
        fingerprint: 'fp-waiter-timeout',
        command: 'pnpm test',
        ownerPid: 502,
      })
    )
    const earlyCancelWaiter = await queue.enqueue(
      request({
        fingerprint: 'fp-waiter-timeout',
        command: 'pnpm test',
        ownerPid: 503,
      })
    )

    await queue.finish(earlyCancelWaiter.id)
    expect(queue.status(leader.id).state).toBe('admitted')

    setTime(24 * 60 * 60_000)
    await queue.tick()
    expect(queue.status(shortWaiter.id)).toMatchObject({
      state: 'queued',
      shared: true,
    })
    expect(queue.status(leader.id).state).toBe('admitted')
    await queue.stop()
  })
})

describe('queued clients', () => {
  it('drops a cancelled waiter without admitting it', async () => {
    const { queue, alive } = setup()
    const holder = await queue.enqueue(request({ key: 'holder', ownerPid: 3 }))
    const first = await queue.enqueue(request({ key: 'a:test', ownerPid: 1 }))
    const second = await queue.enqueue(request({ key: 'b:test', ownerPid: 2 }))

    alive.mockImplementation((async (pid: number) => pid !== 1) as never)
    await queue.finish(holder.id)

    expect(queue.snapshot().map((job) => job.id)).toEqual([second.id])
    expect(queue.status(second.id).state).toBe('admitted')
    expect(queue.status(first.id).state).not.toBe('admitted')
    await queue.stop()
  })
})
