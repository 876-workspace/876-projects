import { describe, expect, it } from 'vitest'
import {
  AGING_SECONDS,
  decideClaim,
  exitState,
  waitState,
  type WaitingRequest,
} from './execution-request.policy.js'

const capacity = { maxWorkers: 3, availableMb: 4000, pressure: 0 }
const idle = { holding: 0, unstartedMb: 0 }
const request = (
  id: string,
  over: Partial<WaitingRequest> = {}
): WaitingRequest => ({
  id,
  orchestratorId: `orch-${id}`,
  createdAt: 1000,
  memoryMb: 1500,
  ...over,
})

describe('decideClaim', () => {
  it('admits the oldest request first', () => {
    const decision = decideClaim({
      waiting: [request('b', { createdAt: 1010 }), request('a')],
      occupancy: idle,
      capacity,
      now: 1020,
    })
    expect(decision.winnerId).toBe('a')
    expect(decision.waits.get('b')?.code).toBe('MACHINE_AT_CAPACITY')
  })

  it('admits at the slot limit and warns with MACHINE_AT_CAPACITY', () => {
    const decision = decideClaim({
      waiting: [request('a')],
      occupancy: { holding: 3, unstartedMb: 0 },
      capacity,
      now: 1020,
    })
    expect(decision.winnerId).toBe('a')
    expect(decision.waits.has('a')).toBe(false)
    expect(decision.warnings.get('a')?.[0]?.code).toBe('MACHINE_AT_CAPACITY')
  })

  it('admits nothing under memory pressure', () => {
    const decision = decideClaim({
      waiting: [request('a')],
      occupancy: idle,
      capacity: { ...capacity, pressure: 25 },
      now: 1020,
    })
    expect(decision.winnerId).toBeNull()
    expect(decision.waits.get('a')?.code).toBe('MEMORY_PRESSURE')
  })

  it('counts memory promised to workers that have not started', () => {
    const decision = decideClaim({
      waiting: [request('a', { memoryMb: 1500 })],
      occupancy: { holding: 1, unstartedMb: 3000 },
      capacity,
      now: 1020,
    })
    expect(decision.waits.get('a')?.code).toBe('INSUFFICIENT_MEMORY')
  })

  it('warns with FAIR_SHARE on a second request of one orchestrator without holding it', () => {
    const decision = decideClaim({
      waiting: [
        request('a', { orchestratorId: 'same' }),
        request('b', { orchestratorId: 'same', createdAt: 1001 }),
      ],
      occupancy: { holding: 0, unstartedMb: 0 },
      capacity,
      now: 1020,
    })
    expect(decision.winnerId).toBe('a')
    expect(decision.warnings.has('a')).toBe(false)
    expect(decision.warnings.get('b')?.[0]?.code).toBe('FAIR_SHARE')
    expect(decision.warnings.get('b')?.[0]?.detail).toContain(
      '1 queued request'
    )
    // It is not held for fair share: it only waits for the request admitted first.
    expect(decision.waits.get('b')?.code).not.toBe('FAIR_SHARE')
  })

  it('does not block the line on a request that cannot run', () => {
    const decision = decideClaim({
      waiting: [
        request('dependent', {
          gate: { code: 'DEPENDENCY_PENDING', detail: 'waiting' },
        }),
        request('big', { createdAt: 1001, memoryMb: 9000 }),
        request('small', { createdAt: 1002, memoryMb: 800 }),
      ],
      occupancy: idle,
      capacity,
      now: 1005,
    })
    expect(decision.winnerId).toBe('small')
    expect(decision.waits.get('dependent')?.code).toBe('DEPENDENCY_PENDING')
    expect(decision.waits.get('big')?.code).toBe('INSUFFICIENT_MEMORY')
  })

  it('stops later requests overtaking one that waited past the aging limit', () => {
    const now = 1000 + AGING_SECONDS + 1
    const starving = request('big', { memoryMb: 3500 })
    const tight = decideClaim({
      waiting: [
        starving,
        request('small', { createdAt: 1500, memoryMb: 1000 }),
      ],
      occupancy: { holding: 1, unstartedMb: 0 },
      capacity: { ...capacity, availableMb: 3400 },
      now,
    })
    // 'big' does not fit (3400 < 3500) and small would not leave room for it later.
    expect(tight.waits.get('big')?.code).toBe('INSUFFICIENT_MEMORY')
    expect(tight.winnerId).toBeNull()
    expect(tight.waits.get('small')?.detail).toContain('older request')
    // Without the aging limit the small request simply runs.
    const young = decideClaim({
      waiting: [
        starving,
        request('small', { createdAt: 1500, memoryMb: 1000 }),
      ],
      occupancy: { holding: 1, unstartedMb: 0 },
      capacity: { ...capacity, availableMb: 3400 },
      now: 1400,
    })
    expect(young.winnerId).toBe('small')
  })
})

describe('request states', () => {
  it('queues a full machine and blocks on work-level waits', () => {
    expect(waitState('MACHINE_AT_CAPACITY')).toBe('queued')
    expect(waitState('ISSUE_CLAIMED')).toBe('blocked')
    expect(waitState('OPERATION_LOCK_HELD')).toBe('blocked')
  })

  it('maps exit classes to terminal states', () => {
    expect(exitState('completed')).toBe('completed')
    expect(exitState('cancelled')).toBe('cancelled')
    for (const exit of [
      'oom',
      'quota',
      'auth',
      'machine-lost',
      'unknown',
    ] as const)
      expect(exitState(exit)).toBe('failed')
  })
})
