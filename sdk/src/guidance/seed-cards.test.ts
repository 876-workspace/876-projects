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
  it('provides five troubleshooting artifacts with error code applicability', () => {
    const troubleshooting = systemGuidanceSeed.filter((entry) =>
      entry.artifact.slug.startsWith('projects/troubleshooting/')
    )
    expect(troubleshooting.map((entry) => entry.artifact.slug)).toEqual([
      'projects/troubleshooting/delegate-environment',
      'projects/troubleshooting/delegate-harness',
      'projects/troubleshooting/route-suspended',
      'projects/troubleshooting/brief-attempts',
      'projects/troubleshooting/process-ownership',
    ])
    expect(
      troubleshooting.every(
        (entry) =>
          entry.artifact.kind === 'troubleshooting' &&
          entry.revision.enforcement === 'recommended' &&
          entry.revision.applicability.tools.length > 0 &&
          entry.revision.applicability.errorCodes.length > 0 &&
          [entry.revision.card.summary, ...entry.revision.card.rules]
            .join(' ')
            .split(/\s+/).length <= 120
      )
    ).toBe(true)
  })
})
