import { describe, expect, it } from 'vitest'
import { createObserverRetryState } from './observer-retry.js'

describe('createObserverRetryState', () => {
  it('logs the first failure once, backs off 5s doubling to 300s, and reports recovery', () => {
    let t = 0
    const retry = createObserverRetryState(() => t)
    expect(retry.canAttempt()).toBe(true)
    expect(retry.recordFailure('403').shouldLog).toBe(true)
    expect(retry.canAttempt()).toBe(false)
    t = 5_000
    expect(retry.canAttempt()).toBe(true)
    const second = retry.recordFailure('403 again')
    expect(second.shouldLog).toBe(false)
    expect(second.delayMs).toBe(10_000)
    for (let i = 0; i < 10; i += 1) retry.recordFailure('x')
    expect(retry.recordFailure('x').delayMs).toBe(300_000)
    expect(retry.recordSuccess()).toEqual({ recovered: true, reason: 'x' })
    expect(retry.canAttempt()).toBe(true)
    expect(retry.recordSuccess().recovered).toBe(false)
    expect(retry.recordFailure('later').shouldLog).toBe(true)
  })
})
