import { describe, expect, it } from 'vitest'

import { statusUpdateProgressSchema } from './index.js'

describe('status update progress', () => {
  it('requires a schemaVersion on progress snapshots', () => {
    expect(statusUpdateProgressSchema.safeParse({}).success).toBe(false)
    expect(
      statusUpdateProgressSchema.safeParse({ schemaVersion: 1, done: 3 })
        .success
    ).toBe(true)
  })
})
