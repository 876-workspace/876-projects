import { describe, expect, it } from 'vitest'
import { systemGuidanceSeed } from './seed.js'

describe('contextual guidance seed', () => {
  it('provides four bounded cards for publication', () => {
    const cards = systemGuidanceSeed.filter((entry) =>
      entry.artifact.slug.startsWith('projects/cards/')
    )
    expect(cards.map((entry) => entry.artifact.slug)).toEqual([
      'projects/cards/where-work-goes',
      'projects/cards/delegation',
      'projects/cards/finish',
      'projects/cards/planning',
    ])
    expect(
      cards.every(
        ({ revision }) =>
          [revision.card.summary, ...revision.card.rules].join(' ').split(/\s+/)
            .length <= 120
      )
    ).toBe(true)
  })
})
