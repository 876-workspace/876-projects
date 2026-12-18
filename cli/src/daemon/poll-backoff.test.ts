import { describe, expect, it } from 'vitest'

import { createChangeThrottle, createPollBackoff } from './poll-backoff.js'

describe('poll backoff', () => {
  it('starts at 5 s, doubles and caps at 60 s', () => {
    const backoff = createPollBackoff()
    expect([1, 2, 3, 4, 5, 6].map(() => backoff.next())).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000,
    ])
  })

  it('resets to 5 s on activity', () => {
    const backoff = createPollBackoff()
    backoff.next()
    backoff.next()
    backoff.reset()
    expect(backoff.next()).toBe(5_000)
  })
})

describe('change throttle', () => {
  it('sends changes at once and repeats only after the interval', () => {
    let now = 0
    const throttle = createChangeThrottle({
      intervalMs: 60_000,
      now: () => now,
    })
    expect(throttle.shouldSend('a', { n: 1 })).toBe(true)
    throttle.sent('a', { n: 1 })
    now = 59_000
    expect(throttle.shouldSend('a', { n: 1 })).toBe(false)
    expect(throttle.shouldSend('a', { n: 2 })).toBe(true)
    expect(throttle.shouldSend('b', { n: 1 })).toBe(true)
    now = 60_000
    expect(throttle.shouldSend('a', { n: 1 })).toBe(true)
  })
})
