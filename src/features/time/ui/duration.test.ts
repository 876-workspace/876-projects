import { describe, expect, it } from 'vitest'

import { formatElapsedTick, formatMinutesToHMM } from './duration.js'

describe('formatMinutesToHMM', () => {
  it('formats minutes as H:MM', () => {
    expect(formatMinutesToHMM(150)).toBe('2:30')
  })

  it('pads single-digit minutes', () => {
    expect(formatMinutesToHMM(65)).toBe('1:05')
  })

  it('formats zero', () => {
    expect(formatMinutesToHMM(0)).toBe('0:00')
  })

  it('floors fractional minutes', () => {
    expect(formatMinutesToHMM(90.9)).toBe('1:30')
  })

  it('clamps negative input', () => {
    expect(formatMinutesToHMM(-5)).toBe('0:00')
  })

  it('clamps non-finite input', () => {
    expect(formatMinutesToHMM(Number.NaN)).toBe('0:00')
  })
})

describe('formatElapsedTick', () => {
  it('formats sub-hour spans as M:SS', () => {
    expect(formatElapsedTick(65)).toBe('1:05')
  })

  it('formats hour spans as H:MM:SS', () => {
    expect(formatElapsedTick(3665)).toBe('1:01:05')
  })

  it('clamps negative spans', () => {
    expect(formatElapsedTick(-3)).toBe('0:00')
  })
})
