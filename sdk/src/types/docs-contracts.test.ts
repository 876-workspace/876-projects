import { describe, expect, it } from 'vitest'
import { errorRetryable } from './docs-contracts.js'

describe('errorRetryable', () => {
  it('prefers what the source says, then the status', () => {
    expect(errorRetryable(404, true)).toBe(true)
    expect(errorRetryable(429, null)).toBe(true)
    expect(errorRetryable(404, null)).toBe(false)
    expect(errorRetryable(500, null)).toBeNull()
    expect(errorRetryable(null, null)).toBeNull()
  })
})
