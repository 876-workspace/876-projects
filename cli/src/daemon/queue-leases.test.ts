import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  HeavyRequest,
  HeavyVerifyResult,
} from '@876/projects/agent-daemon'

import { Costs, DEFAULT_COST_MB, repositoryKey } from './costs.js'
import {
  HeavyQueue,
  VERIFICATION_REUSE_TTL_MS,
  decideHeavyAdmission,
  heavyConcurrencyLimit,
  type Capacity,
} from './queue.js'

function request(overrides: Partial<HeavyRequest> = {}): HeavyRequest {
  return {
    jobClass: 'check',
    key: 'projects:check',
    maxWaitMs: 60_000,
    ownerPid: 100,
    ownerStartTime: '12345',
    executionId: 'exec_worker',
    who: 'exec_worker',
    command: 'pnpm typecheck',
    fingerprint: 'fp-commit-1',
    ...overrides,
  }
}

function passed(overrides: Partial<HeavyVerifyResult> = {}): HeavyVerifyResult {
  return {
    exitCode: 0,
    durationMs: 4000,
    testCount: null,
    failureCount: null,
    outputDigest: null,
    verificationId: 'verif_1',
    status: 'passed',
    summary: 'ok',
    startedAt: 1000,
    finishedAt: 5000,
    ...overrides,
  }
}

function setup(capacity: Partial<Capacity> = {}) {
  let now = 0
  const cap: Capacity = {
    availableMb: 14_000,
    totalMb: 16_384,
    cores: 8,
    pressure: 0,
    ...capacity,
  }
  const costs = new Costs('/unused/costs.json', () => now)
  vi.spyOn(costs, 'record').mockResolvedValue()
  vi.spyOn(costs, 'recordCandidate').mockResolvedValue()
  vi.spyOn(costs, 'flush').mockResolvedValue()
  const queue = new HeavyQueue({
    costs,
    machine: () => 'dev-host',
    capacity: async () => cap,
    now: () => now,
    alive: async () => true,
    sample: async () => 1700,
  })
  return { queue, costs, setTime: (value: number) => (now = value) }
}

afterEach(() => vi.restoreAllMocks())

describe('heavy leases', () => {
  it('runs one of ten concurrent checks on one commit and hands the rest its result', async () => {
    const { queue } = setup()
    const statuses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        queue.enqueue(request({ ownerPid: 100 + index }))
      )
    )
    expect(statuses.filter((status) => status.state === 'admitted')).toHaveLength(1)
    const waiters = statuses.filter((status) => status.shared)
    expect(waiters).toHaveLength(9)

    const leader = statuses.find((status) => status.state === 'admitted')!
    await queue.started(leader.id, 100, '12345', 'verif_1')
    const result = passed()
    await queue.finish(leader.id, false, result)
    for (const waiter of waiters)
      expect(queue.status(waiter.id)).toMatchObject({
        state: 'completed',
        shared: true,
        verificationId: 'verif_1',
        verifyResult: result,
      })
    await queue.stop()
  })

  it('reuses a passed result for the same commit, tree, command and toolchain without running again', async () => {
    const { queue, setTime } = setup()
    const first = await queue.enqueue(request())
    await queue.started(first.id, 100, '12345', 'verif_1')
    setTime(5000)
    await queue.finish(first.id, false, passed())

    const again = await queue.enqueue(request({ ownerPid: 200 }))
    expect(again).toMatchObject({
      state: 'completed',
      shared: true,
      reason: 'reused',
      verificationId: 'verif_1',
    })
    // A different working tree or command is a different verification.
    const otherTree = await queue.enqueue(request({ ownerPid: 201, fingerprint: 'fp-commit-2' }))
    expect(otherTree.state).toBe('admitted')
    const otherCommand = await queue.enqueue(request({ ownerPid: 202, command: 'pnpm test' }))
    expect(otherCommand.state).toBe('admitted')

    setTime(5000 + VERIFICATION_REUSE_TTL_MS + 1)
    const stale = await queue.enqueue(request({ ownerPid: 203 }))
    expect(stale.state).toBe('admitted')
    await queue.stop()
  })

  it('never reuses a failed result', async () => {
    const { queue } = setup()
    const first = await queue.enqueue(request())
    await queue.started(first.id, 100, '12345', 'verif_1')
    await queue.finish(
      first.id,
      false,
      passed({ exitCode: 1, status: 'failed', failureCount: 3 })
    )
    const again = await queue.enqueue(request({ ownerPid: 200 }))
    expect(again.state).toBe('admitted')
    await queue.stop()
  })

  it('lets one deploy or migrate run at a time but several checks', async () => {
    const { queue } = setup()
    const deployA = await queue.enqueue(
      request({ jobClass: 'deploy', key: 'web:deploy', fingerprint: undefined, command: undefined, ownerPid: 1 })
    )
    const deployB = await queue.enqueue(
      request({ jobClass: 'deploy', key: 'api:deploy', fingerprint: undefined, command: undefined, ownerPid: 2 })
    )
    expect(deployA.state).toBe('admitted')
    expect(deployB.state).toBe('queued')
    expect(deployB.reason).toContain('deploy job is already running')
    const check = await queue.enqueue(
      request({ key: 'web:check', fingerprint: undefined, command: undefined, ownerPid: 3 })
    )
    expect(check.state).toBe('admitted')
    await queue.stop()
  })

  it('derives the concurrency limit from memory and the measured cost', () => {
    const machine = { cores: 8, totalMb: 8192 }
    // 8192 MB less the 1536 MB reserve holds two 3000 MB jobs, not four.
    expect(heavyConcurrencyLimit(machine, 3000)).toBe(2)
    expect(heavyConcurrencyLimit(machine, 500)).toBe(4)
    expect(heavyConcurrencyLimit({ cores: 2, totalMb: 3000 }, 5000)).toBe(1)
    const cap: Capacity = { availableMb: 6000, totalMb: 8192, cores: 8, pressure: 0 }
    expect(decideHeavyAdmission(cap, 3000, 1).admit).toBe(true)
    expect(decideHeavyAdmission(cap, 3000, 2)).toMatchObject({
      admit: false,
      reason: expect.stringContaining('limit 2'),
    })
  })

  it('keeps a measured cost per repository and falls back to the key, then the class', async () => {
    const costs = new Costs('/unused/costs.json')
    vi.spyOn(costs, 'flush').mockResolvedValue()
    await costs.record(repositoryKey('big-repo', 'check'), 4096, 8192)
    await costs.record('check', 900, 8192)
    expect(costs.cost('check', 'check', 'big-repo')).toBeGreaterThanOrEqual(4096)
    expect(costs.cost('check', 'check', 'small-repo')).toBeLessThan(2000)
    expect(costs.cost('build', 'build', 'small-repo')).toBe(DEFAULT_COST_MB.build)
  })
})
