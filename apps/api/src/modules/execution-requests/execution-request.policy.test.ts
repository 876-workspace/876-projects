import { describe, expect, it } from 'vitest'
import {
  decideClaim,
  exitState,
  waitState,
  type WaitingRequest,
} from './execution-request.policy.js'

const capacity = { maxWorkers: 3, availableMb: 4000, pressure: 0 }
const idle = { holding: 0 }
const request = (
  id: string,
  over: Partial<WaitingRequest> = {}
): WaitingRequest => ({
  id,
  orchestratorId: `orch-${id}`,
  createdAt: 1000,
  ...over,
})

describe('decideClaim', () => {
  it('admits the oldest request first', () => {
    const decision = decideClaim({
      waiting: [request('b', { createdAt: 1010 }), request('a')],
      occupancy: idle,
      capacity,
    })
    expect(decision.winnerId).toBe('a')
    expect(decision.waits.get('b')?.code).toBe('MACHINE_AT_CAPACITY')
  })

  it('holds at the slot limit', () => {
    const decision = decideClaim({
      waiting: [request('a')],
      occupancy: { holding: 3 },
      capacity,
    })
    expect(decision.winnerId).toBeNull()
    expect(decision.waits.get('a')?.code).toBe('MACHINE_AT_CAPACITY')
  })

  it('admits with zero available memory and 90% pressure', () => {
    const lowMemory = { ...capacity, availableMb: 0, pressure: 90 }
    const decision = decideClaim({
      waiting: [request('a')],
      occupancy: idle,
      capacity: lowMemory,
    })
    expect(decision.winnerId).toBe('a')
    expect(decision.waits.size).toBe(0)
  })

  it('warns with FAIR_SHARE on a second request of one orchestrator without holding it', () => {
    const decision = decideClaim({
      waiting: [
        request('a', { orchestratorId: 'same' }),
        request('b', { orchestratorId: 'same', createdAt: 1001 }),
      ],
      occupancy: { holding: 0 },
      capacity,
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

  it('skips a blocked dependency and admits the oldest eligible request', () => {
    const decision = decideClaim({
      waiting: [
        request('dependent', {
          gate: { code: 'DEPENDENCY_PENDING', detail: 'waiting' },
        }),
        request('older', { createdAt: 1001 }),
        request('newer', { createdAt: 1002 }),
      ],
      occupancy: idle,
      capacity,
    })
    expect(decision.winnerId).toBe('older')
    expect(decision.waits.get('dependent')?.code).toBe('DEPENDENCY_PENDING')
    expect(decision.waits.get('newer')?.code).toBe('MACHINE_AT_CAPACITY')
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
