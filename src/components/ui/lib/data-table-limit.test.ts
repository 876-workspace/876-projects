import { describe, expect, it } from 'vitest'

import { resolveDataTableLimit } from './data-table-limit.js'

describe('resolveDataTableLimit', () => {

  it('falls back to the default for an unsupported or missing value', () => {
    expect(resolveDataTableLimit('7')).toBe(20)
    expect(resolveDataTableLimit(undefined)).toBe(20)
    expect(resolveDataTableLimit('not-a-number')).toBe(20)
  })
})
