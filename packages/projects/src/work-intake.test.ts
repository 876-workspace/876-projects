import { describe, expect, it } from 'vitest'
import { workIntentSchema, workShapeSchema } from './work-intake'

describe('work shapes', () => {
  it('accepts the canonical multi-issue work shape', () => {
    expect(workShapeSchema.parse('multi-issue-work')).toBe('multi-issue-work')
  })

  it('accepts a milestone-scoped work intent', () => {
    expect(
      workIntentSchema.parse({
        shape: 'feature',
        summary: 'Ship it.',
        milestoneId: 'ms_1',
      }).milestoneId
    ).toBe('ms_1')
  })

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
