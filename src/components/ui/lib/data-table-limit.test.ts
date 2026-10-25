import { describe, expect, it } from 'vitest'

import { resolveDataTableLimit } from './data-table-limit.js'

describe('resolveDataTableLimit', () => {
  it('accepts every supported page size', () => {
    expect(resolveDataTableLimit('10')).toBe(10)
    expect(resolveDataTableLimit('20')).toBe(20)
    expect(resolveDataTableLimit('50')).toBe(50)
    expect(resolveDataTableLimit('100')).toBe(100)
    expect(resolveDataTableLimit(50)).toBe(50)
  })

  it('falls back to the default for an unsupported or missing value', () => {
    expect(resolveDataTableLimit('7')).toBe(20)
    expect(resolveDataTableLimit(undefined)).toBe(20)
    expect(resolveDataTableLimit('not-a-number')).toBe(20)
  })
})
