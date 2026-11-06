import { describe, expect, it } from 'vitest'
import { systemGuidanceSeed } from './seed.js'

describe('contextual guidance seed', () => {
  it('publishes representation guidance without overriding planning rules', () => {
    const guide = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/planning-exhibits'
    )
    const card = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/cards/planning'
    )
    expect(guide?.revision.bodyMarkdown).toContain(
      'Never drop, rename or reorder a required section to fit an exhibit, and never add content your rules forbid.'
    )
    expect(guide?.revision.bodyMarkdown).toContain('dryRun: true')
    expect(card?.revision.card.rules).toContain(
      'For Visual Plan representation, see projects/planning-exhibits.'
    )
  })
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
