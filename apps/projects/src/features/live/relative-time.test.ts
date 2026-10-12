import { describe, expect, it } from 'vitest'
import {
  formatRelativeTime,
  formatDuration,
  formatCompactRelativeTime,
} from './relative-time'
const now = 1_800_000_000
describe('relative time', () => {
  it.each([
    [-1, 'just now'],
    [0, 'just now'],
    [14, 'just now'],
    [15, '15 seconds ago'],
    [59, '59 seconds ago'],
    [60, '1 minute ago'],
    [119, '1 minute ago'],
    [3540, '59 minutes ago'],
    [3600, '1 hour ago'],
    [86340, '23 hours ago'],
    [86400, '1 day ago'],
    [97200, '1 day, 3 hours ago'],
    [169200, '1 day, 23 hours ago'],
    [172800, '2 days ago'],
    [518400, '6 days ago'],
    [604800, '1 week ago'],
    [1123200, '1 week ago'],
    [1209600, '2 weeks ago'],
    [1728000, '2 weeks ago'],
    [3542400, '5 weeks ago'],
  ])('formats %i seconds', (age, label) =>
    expect(formatRelativeTime(now - age, now)).toBe(label)
  )
  it('uses dates at six weeks and contextual labels', () => {
    expect(formatRelativeTime(now - 3628800, now)).toMatch(/\w+ \d+, \d{4}/)
    expect(formatRelativeTime(now, now, 'started')).toBe('Started just now')
    expect(formatRelativeTime(now - 171 * 3600, now)).toBe('1 week ago')
    expect(formatDuration(13920)).toBe('3 h 52 min')
  })
})

describe('compact relative time', () => {
  it.each([
    [-1, 'just now'],
    [0, 'just now'],
    [14, 'just now'],
    [15, '15 sec ago'],
    [59, '59 sec ago'],
    [60, '1 min ago'],
    [119, '1 min ago'],
    [3540, '59 min ago'],
    [3600, '1 hr ago'],
    [86340, '23 hr ago'],
    [86400, '1 day ago'],
    [97200, '1 day, 3 hr ago'],
    [169200, '1 day, 23 hr ago'],
    [172800, '2 days ago'],
    [518400, '6 days ago'],
    [604800, '1 week ago'],
    [1123200, '1 week ago'],
    [1209600, '2 weeks ago'],
    [1728000, '2 weeks ago'],
    [3542400, '5 weeks ago'],
  ])('formats %i seconds', (age, label) =>
    expect(formatCompactRelativeTime(now - age, now)).toBe(label)
  )
  it('uses dates at six weeks and contextual labels', () => {
    expect(formatCompactRelativeTime(now - 3628800, now)).toMatch(
      /\w+ \d+, \d{4}/
    )
    expect(formatCompactRelativeTime(now, now, 'started')).toBe(
      'Started just now'
    )
    expect(formatCompactRelativeTime(now - 171 * 3600, now)).toBe('1 week ago')
  })
})
