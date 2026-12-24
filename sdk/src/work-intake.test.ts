import { describe, expect, it } from 'vitest'
import { workIntentSchema } from './work-intake.js'

describe('work shapes', () => {

  it('rejects retired shapes and legacy fields', () => {
    expect(() =>
      workIntentSchema.parse({ shape: 'initiative', summary: 'Ship it.' })
    ).toThrow()
    expect(() =>
      workIntentSchema.parse({ shape: 'goal', summary: 'Ship it.' })
    ).toThrow()
    expect(() =>
      workIntentSchema.parse({
        shape: 'feature',
        summary: 'Ship it.',
        phaseId: 'ms_1',
      })
    ).toThrow()
  })
})
