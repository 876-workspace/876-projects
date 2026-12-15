import { describe, expect, it } from 'vitest'
import {
  formatAgo,
  formatClock,
  formatWhen,
  startOfZonedDay,
  startOfZonedWeek,
  zoneOffsetSeconds,
} from './fleet-time.js'

// Thursday 2026-12-10 15:00:00 UTC, which is 10:00 in New York.
const NOW = Date.UTC(2026, 11, 10, 15, 0, 0) / 1000
const NY = 'America/New_York'

describe('fleet times', () => {
  it('reads clocks in the viewer zone, and labels UTC before it is known', () => {
    expect(formatClock(NOW, NY)).toBe('10:00 AM')
    expect(formatClock(NOW)).toBe('3:00 PM UTC')
    expect(zoneOffsetSeconds(NOW, NY)).toBe(-5 * 3600)
  })

  it('says a reset the way a person would', () => {
    expect(formatWhen(NOW + 25 * 60, NOW, NY)).toBe('in 25 min')
    expect(formatWhen(NOW + 10 * 3600 + 32 * 60, NOW, NY)).toBe('8:32 PM')
    expect(formatWhen(NOW + 2 * 86400 + 2 * 3600, NOW, NY)).toBe('Sat 12:00 PM')
    expect(formatWhen(NOW + 6 * 86400, NOW, NY)).toBe('Wed 10:00 AM')
    expect(formatWhen(NOW + 10 * 86400, NOW, NY)).toBe('20 Dec')
  })

  it('finds local midnight and Monday', () => {
    expect(startOfZonedDay(NOW, NY)).toBe(Date.UTC(2026, 11, 10, 5) / 1000)
    expect(startOfZonedWeek(NOW, NY)).toBe(Date.UTC(2026, 11, 7, 5) / 1000)
    expect(startOfZonedDay(NOW)).toBe(Date.UTC(2026, 11, 10) / 1000)
  })

  it('gives ages in words', () => {
    expect(formatAgo(NOW - 30, NOW)).toBe('just now')
    expect(formatAgo(NOW - 120, NOW)).toBe('2 min ago')
    expect(formatAgo(NOW - 4 * 86400, NOW)).toBe('4 days ago')
  })
})
