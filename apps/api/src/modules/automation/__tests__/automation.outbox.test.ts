import { describe, expect, it } from 'vitest'

import { computeRetryDelaySeconds } from '../automation.repository.js'

describe('retry backoff', () => {
  it('starts at thirty seconds and doubles', () => {
    expect(computeRetryDelaySeconds(1)).toBe(30)
    expect(computeRetryDelaySeconds(2)).toBe(60)
    expect(computeRetryDelaySeconds(3)).toBe(120)
    expect(computeRetryDelaySeconds(4)).toBe(240)
  })

  it('caps the delay at one hour', () => {
    expect(computeRetryDelaySeconds(10)).toBe(3600)
  })
})
