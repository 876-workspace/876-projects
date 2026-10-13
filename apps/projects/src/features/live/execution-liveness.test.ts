import { describe, expect, it } from 'vitest'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import {
  isObservedLive,
  livenessRank,
  mostLiveExecution,
  runPhase,
  leadExecution,
  executionChildren,
} from './execution-liveness'
import { liveWork } from './live-fixtures'

function execution(
  overrides: Partial<ActiveExecutionSummary> = {}
): ActiveExecutionSummary {
  return { ...liveWork().activeExecutions[0]!, ...overrides }
}

describe('execution liveness', () => {
  it('features the resumed root without treating replaced roots as children', () => {
    const old = execution({
      id: 'old',
      startedAt: 100,
      rawModelIdentifier: 'gpt-6-sol',
      presence: {
        state: 'live',
        lastActivityAt: 900,
        ageSeconds: 100,
        expiresAt: 950,
      },
    })
    const resumed = execution({
      id: 'resumed',
      startedAt: 990,
      rawModelIdentifier: 'gpt-6.1-sol',
    })
    const child = execution({
      id: 'child',
      parentExecutionId: 'resumed',
      role: 'reviewer',
    })
    expect(leadExecution([old, child, resumed], 1000)?.id).toBe('resumed')
    expect(leadExecution([resumed, old, child], 1000)?.id).toBe('resumed')
    expect(executionChildren([old, resumed, child])).toEqual([child])
  })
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

  it('breaks full ties by id so the featured execution never flaps', () => {
    const first = execution({ id: 'a-first' })
    const second = execution({ id: 'b-second' })
    expect(mostLiveExecution([second, first])?.id).toBe('a-first')
    expect(mostLiveExecution([first, second])?.id).toBe('a-first')
  })

  it('maps run status to a sentence-case phase pill without counters', () => {
    expect(runPhase('implementing')).toEqual({
      label: 'Implementing',
      tone: 'neutral',
    })
    expect(runPhase('verifying')).toEqual({
      label: 'Verifying',
      tone: 'good',
    })
    expect(runPhase('blocked')).toEqual({ label: 'Blocked', tone: 'bad' })
    expect(runPhase('failed')).toEqual({ label: 'Failed', tone: 'bad' })
    expect(runPhase(null)).toEqual({ label: 'Working', tone: 'neutral' })
    expect(runPhase(undefined)).toEqual({ label: 'Working', tone: 'neutral' })
  })
})
