import { describe, expect, it } from 'vitest'
import { preferenceWriteInputSchema } from './preferences.js'

describe('preference types', () => {

  it('validates expectedRevision in preferenceWriteInputSchema', () => {
    const input = {
      scopeType: 'user' as const,
      scopeId: 'u1',
      value: 1,
      expectedRevision: 0,
    }
    expect(preferenceWriteInputSchema.parse(input)).toMatchObject(input)
    expect(() =>
      preferenceWriteInputSchema.parse({
        scopeType: 'user',
        scopeId: 'u1',
        value: 1,
        expectedRevision: -1,
      })
    ).toThrow()
  })
})
