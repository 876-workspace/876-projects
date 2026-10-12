import { describe, expect, it } from 'vitest'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import {
  isObservedLive,
  livenessRank,
  mostLiveExecution,
} from './execution-liveness'
import { liveWork } from './live-fixtures'

function execution(
  overrides: Partial<ActiveExecutionSummary> = {}
): ActiveExecutionSummary {
  return { ...liveWork().activeExecutions[0]!, ...overrides }
}

describe('execution liveness', () => {
  it('ranks a live lease above a running status without one', () => {
    const staleRunning = execution({
      id: 'stale',
      status: 'running',
      lastActivityAt: 990,
      presence: {
        state: 'stale',
        basis: 'activity',
        lastActivityAt: 500,
        ageSeconds: 500,
        expiresAt: null,
      },
    })
    const live = execution({
      id: 'live',
      status: 'running',
      lastActivityAt: 980,
      presence: {
        state: 'live',
        basis: 'lease',
        lastActivityAt: 990,
        ageSeconds: 10,
        expiresAt: 1050,
      },
    })
    expect(livenessRank(live)).toBeLessThan(livenessRank(staleRunning))
    expect(isObservedLive(live)).toBe(true)
    expect(isObservedLive(staleRunning)).toBe(false)
    expect(mostLiveExecution([staleRunning, live])?.id).toBe('live')
  })

  it('prefers presence recency, then most recent activity', () => {
    const idle = execution({
      id: 'idle',
      presence: {
        state: 'idle',
        basis: 'activity',
        lastActivityAt: 900,
        ageSeconds: 100,
        expiresAt: null,
      },
      lastActivityAt: 900,
    })
    const recent = execution({
      id: 'recent',
      presence: {
        state: 'recent',
        basis: 'activity',
        lastActivityAt: 800,
        ageSeconds: 200,
        expiresAt: null,
      },
      lastActivityAt: 800,
    })
    expect(mostLiveExecution([idle, recent])?.id).toBe('recent')
    const newerIdle = execution({
      ...idle,
      id: 'newer-idle',
      lastActivityAt: 950,
    })
    expect(mostLiveExecution([idle, newerIdle])?.id).toBe('newer-idle')
    expect(mostLiveExecution([])).toBeUndefined()
  })
})
