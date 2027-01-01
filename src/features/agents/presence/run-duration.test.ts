import { describe, expect, it } from 'vitest'
import { formatRunDuration } from './run-duration'

describe('formatRunDuration', () => {
  it('reads a total under a minute in seconds, with or without precision', () => {
    expect(formatRunDuration(12)).toBe('12s')
    expect(formatRunDuration(59.9)).toBe('59s')
    expect(formatRunDuration(60)).toBe('1m')
  })
})
