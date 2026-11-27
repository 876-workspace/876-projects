import { describe, expect, it } from 'vitest'
import { parseLeftoverGraceMs } from './index.js'

describe('parseLeftoverGraceMs', () => {
  it('uses a positive number of milliseconds', () => {
    expect(parseLeftoverGraceMs('30000')).toBe(30000)
  })

  it('falls back to the default when unset or blank', () => {
    expect(parseLeftoverGraceMs(undefined)).toBeNull()
    expect(parseLeftoverGraceMs('')).toBeNull()
    expect(parseLeftoverGraceMs('  ')).toBeNull()
  })

  it('rejects zero, negative and non-numeric values with a warning instead of stopping leftovers at once', () => {
    for (const raw of ['0', '-5', 'abc', 'Infinity']) {
      const warnings: string[] = []
      expect(parseLeftoverGraceMs(raw, (m) => warnings.push(m))).toBeNull()
      expect(warnings).toHaveLength(1)
    }
  })
})
