import { describe, expect, it } from 'vitest'
import { cycleWindow } from '../cycle-cadence.js'

describe('Team cycle calendar cadence', () => {
  it('preserves local midnight across spring DST and a cooldown', () => {
    const window = cycleWindow(
      Date.parse('2026-03-02T15:00:00Z') / 1000,
      'America/New_York',
      1,
      1,
      1
    )
    expect(new Date(window.startsAt * 1000).toISOString()).toBe(
      '2026-03-02T05:00:00.000Z'
    )
    expect(new Date(window.endsAt * 1000).toISOString()).toBe(
      '2026-03-09T04:00:00.000Z'
    )
    expect(new Date(window.nextStartsAt * 1000).toISOString()).toBe(
      '2026-03-16T04:00:00.000Z'
    )
  })

  it('preserves local midnight across autumn DST in another timezone', () => {
    const window = cycleWindow(
      Date.parse('2026-10-19T12:00:00Z') / 1000,
      'Europe/London',
      1,
      1,
      0
    )
    expect(new Date(window.startsAt * 1000).toISOString()).toBe(
      '2026-10-18T23:00:00.000Z'
    )
    expect(new Date(window.endsAt * 1000).toISOString()).toBe(
      '2026-10-26T00:00:00.000Z'
    )
    expect(window.nextStartsAt).toBe(window.endsAt)
  })
})
