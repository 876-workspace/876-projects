import { describe, expect, it } from 'vitest'
import {
  applyCardFeatures,
  featureFilterApplies,
  GUIDANCE_CARD_SLUGS,
} from './delivery.js'
import { systemGuidanceSeed } from './seed.js'

const on = {
  liveSessions: true,
  goals: true,
  cycles: true,
  timeTracking: true,
  captures: true,
  transcriptCapture: false,
}
const card = (slug: string) =>
  systemGuidanceSeed.find((e) => e.artifact.slug === slug)!.revision.card

describe('card feature filtering', () => {
  it('drops cycle rules when cycles are disabled', () => {
    const where = card(GUIDANCE_CARD_SLUGS.whereWorkGoes)
    expect(
      applyCardFeatures(
        GUIDANCE_CARD_SLUGS.whereWorkGoes,
        where,
        on
      )!.rules.join(' ')
    ).toMatch(/cycle/i)
    const off = applyCardFeatures(GUIDANCE_CARD_SLUGS.whereWorkGoes, where, {
      ...on,
      cycles: false,
    })!
    expect(off.rules.join(' ')).not.toMatch(/cycle/i)
    expect(off.rules.length).toBeGreaterThan(0)
  })
  it('hides feature-gated cards entirely', () => {
    expect(
      applyCardFeatures(
        GUIDANCE_CARD_SLUGS.planning,
        card(GUIDANCE_CARD_SLUGS.planning),
        { ...on, goals: false }
      )
    ).toBeNull()
    expect(
      applyCardFeatures(
        GUIDANCE_CARD_SLUGS.finish,
        card(GUIDANCE_CARD_SLUGS.finish),
        { ...on, liveSessions: false }
      )
    ).toBeNull()
  })
  it('exempts templates, harness guides and model guides from feature filtering', () => {
    expect(featureFilterApplies('template')).toBe(false)
    expect(featureFilterApplies('harness-guide')).toBe(false)
    expect(featureFilterApplies('model-guide')).toBe(false)
    expect(featureFilterApplies('rule')).toBe(true)
  })
})
