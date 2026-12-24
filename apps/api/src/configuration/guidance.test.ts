import { describe, expect, it } from 'vitest'
import { modelGuidanceInlineBudget } from './guidance.js'

describe('model guidance configuration', () => {

  it('reads positive integer budget from environment', () => {
    expect(
      modelGuidanceInlineBudget({ MODEL_GUIDANCE_INLINE_CHARS: '4000' })
    ).toBe(4000)
    expect(
      modelGuidanceInlineBudget({ MODEL_GUIDANCE_INLINE_CHARS: '12000' })
    ).toBe(12000)
  })

  it('falls back to default for invalid or negative values', () => {
    expect(
      modelGuidanceInlineBudget({ MODEL_GUIDANCE_INLINE_CHARS: '-500' })
    ).toBe(6000)
    expect(
      modelGuidanceInlineBudget({ MODEL_GUIDANCE_INLINE_CHARS: 'invalid' })
    ).toBe(6000)
    expect(
      modelGuidanceInlineBudget({ MODEL_GUIDANCE_INLINE_CHARS: '3.14' })
    ).toBe(6000)
  })
})
