import { describe, expect, it } from 'vitest'
import { executionMetadataSchema } from './contracts.js'

describe('execution metadata bounds', () => {
  it('accepts small adapter annotations and rejects large, deeply nested or captured bodies', () => {
    expect(
      executionMetadataSchema.safeParse({
        adapter: 'codex-cli',
        transcriptCapture: 'off',
      }).success
    ).toBe(true)
    expect(
      executionMetadataSchema.safeParse({ payload: 'x'.repeat(16384) }).success
    ).toBe(false)
    expect(
      executionMetadataSchema.safeParse({
        one: { two: { three: { four: { five: { six: { seven: true } } } } } },
      }).success
    ).toBe(false)
    expect(
      executionMetadataSchema.safeParse({
        adapter: { transcript_body: 'forbidden' },
      }).success
    ).toBe(false)
  })
})
