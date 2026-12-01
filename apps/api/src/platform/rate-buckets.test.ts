import { expect, it } from 'vitest'
import { RateBuckets } from './rate-buckets.js'

it('reclaims expired buckets across request windows and caps live keys', () => {
  const buckets = new RateBuckets(60_000, 2)
  for (let window = 0; window < 1_000; window++) {
    const now = window * 60_000
    const first = `${window}:first`
    expect(buckets.allow(first, 1, now)).toBe(true)
    expect(buckets.allow(first, 1, now)).toBe(false)
    expect(buckets.allow(`${window}:second`, 1, now)).toBe(true)
    expect(buckets.allow(`${window}:third`, 1, now)).toBe(false)
  }
})
