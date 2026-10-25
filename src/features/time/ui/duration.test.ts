import { describe, expect, it } from 'vitest'

import {
  formatElapsedTick,
  formatMinutesToHMM,
  parseDurationToMinutes,
} from './duration.js'

describe('parseDurationToMinutes', () => {
  describe('H:MM shape', () => {
    it('parses colon time into minutes', () => {
      expect(parseDurationToMinutes('2:30')).toBe(150)
    })

    it('parses single-digit minutes', () => {
      expect(parseDurationToMinutes('1:05')).toBe(65)
    })

    it('parses zero duration', () => {
      expect(parseDurationToMinutes('0:00')).toBe(0)
    })

    it('rejects minutes of 60 or more', () => {
      expect(parseDurationToMinutes('2:75')).toBeNull()
    })

    it('rejects a second colon segment', () => {
      expect(parseDurationToMinutes('1:2:3')).toBeNull()
    })

    it('rejects a unit suffix on colon time', () => {
      expect(parseDurationToMinutes('2:30m')).toBeNull()
    })

    it('rejects outsized hours', () => {
      expect(parseDurationToMinutes('10000:00')).toBeNull()
    })
  })

  describe('decimal hours', () => {
    it('parses a bare decimal as hours', () => {
      expect(parseDurationToMinutes('2.5')).toBe(150)
    })

    it('parses an explicit hour suffix', () => {
      expect(parseDurationToMinutes('1.5h')).toBe(90)
    })

    it('rounds fractional minutes to the nearest minute', () => {
      expect(parseDurationToMinutes('1.11')).toBe(67)
    })

    it('parses whole hours with a suffix', () => {
      expect(parseDurationToMinutes('2h')).toBe(120)
    })
  })

  describe('hour and minute parts', () => {
    it('parses combined parts', () => {
      expect(parseDurationToMinutes('2h 30m')).toBe(150)
    })

    it('parses parts without a separator', () => {
      expect(parseDurationToMinutes('2h30m')).toBe(150)
    })

    it('parses minutes only', () => {
      expect(parseDurationToMinutes('150m')).toBe(150)
    })

    it('parses a bare integer as minutes', () => {
      expect(parseDurationToMinutes('150')).toBe(150)
    })

    it('parses zero minutes', () => {
      expect(parseDurationToMinutes('0')).toBe(0)
    })

    it('trims surrounding whitespace', () => {
      expect(parseDurationToMinutes('  2:30  ')).toBe(150)
    })
  })

  describe('security corpus', () => {
    it('returns null for an empty string', () => {
      expect(parseDurationToMinutes('')).toBeNull()
    })

    it('returns null for whitespace only', () => {
      expect(parseDurationToMinutes('   ')).toBeNull()
    })

    it('returns null for overlong input', () => {
      expect(parseDurationToMinutes(`1${'0'.repeat(60)}`)).toBeNull()
    })

    it('returns null for negative durations', () => {
      expect(parseDurationToMinutes('-30m')).toBeNull()
    })

    it('returns null for an explicit plus sign', () => {
      expect(parseDurationToMinutes('+30')).toBeNull()
    })

    it('returns null for seconds', () => {
      expect(parseDurationToMinutes('90s')).toBeNull()
    })

    it('returns null for exponent notation', () => {
      expect(parseDurationToMinutes('1e3')).toBeNull()
    })

    it('returns null for hex notation', () => {
      expect(parseDurationToMinutes('0x10')).toBeNull()
    })

    it('returns null for comma decimals', () => {
      expect(parseDurationToMinutes('2,5')).toBeNull()
    })

    it('returns null for Infinity', () => {
      expect(parseDurationToMinutes('Infinity')).toBeNull()
    })

    it('returns null for NaN', () => {
      expect(parseDurationToMinutes('NaN')).toBeNull()
    })

    it('returns null for prototype-looking keys', () => {
      expect(parseDurationToMinutes('__proto__')).toBeNull()
    })

    it('returns null for script injection', () => {
      expect(parseDurationToMinutes('<script>2h</script>')).toBeNull()
    })

    it('returns null for template placeholders', () => {
      expect(parseDurationToMinutes('${2h}')).toBeNull()
    })

    it('returns null for unit soup', () => {
      expect(parseDurationToMinutes('2h 30m 10s')).toBeNull()
    })

    it('returns null for words', () => {
      expect(parseDurationToMinutes('two hours')).toBeNull()
    })
  })
})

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
