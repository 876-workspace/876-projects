import { describe, expect, it } from 'vitest'
import { systemGuidanceSeed } from './seed.js'
import { DOCUMENT_TEMPLATES } from './contracts.js'
import {
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'

describe('contextual guidance seed', () => {
  it('contains every templates/<key> slug for all 15 templates with kind template', () => {
    expect(DOCUMENT_TEMPLATES).toHaveLength(15)
    for (const template of DOCUMENT_TEMPLATES) {
      const entry = systemGuidanceSeed.find(
        (e) => e.artifact.slug === `templates/${template.key}`
      )
      expect(entry).toBeDefined()
      expect(entry?.artifact.kind).toBe('template')
      expect(entry?.artifact.name).toBe(template.name)
      expect(entry?.artifact.description).toBe(template.summary)
      expect(entry?.revision.card.summary).toBe(template.summary)
    }
  })
  it('orchestrator-defaults and worker-defaults bodies equal the instruction constants', () => {
    const orch = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/orchestrator-defaults'
    )
    const worker = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/worker-defaults'
    )
    expect(orch?.revision.bodyMarkdown).toBe(ORCHESTRATOR_INSTRUCTIONS)
    expect(worker?.revision.bodyMarkdown).toBe(WORKER_INSTRUCTIONS)
  })
  it('documents automatic status flow, open-decision marking, import flags, and plan.reconcile once per seeded surface', () => {
    const planningFolder = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/planning-folder'
    )!.revision.bodyMarkdown
    const workflows = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/workflows'
    )!.revision.bodyMarkdown
    const planningCard = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/cards/planning'
    )!.revision.card
    const finishCard = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/cards/finish'
    )!.revision.card

    const statusSentence =
      'Statuses of Briefs, phases, Runs, Issues, Plans and Goals follow from final reports and Run completion on their own.'
    const decisionsPrefix =
      'An approval or a delivered phase accepts agreed Decisions; the start of work alone accepts nothing'

    expect(planningFolder).toContain('--issue')
    expect(planningFolder).toContain('--goal')
    expect(planningFolder).toContain('plan.reconcile')
    expect(planningFolder).not.toContain(statusSentence)
    expect(planningFolder).not.toContain(decisionsPrefix)
    expect(workflows).not.toContain(statusSentence)
    expect(workflows).not.toContain(decisionsPrefix)

    expect(planningCard.rules.join(' ')).toContain(decisionsPrefix)
    expect(planningCard.rules.join(' ')).toContain('kind: "open-question"')
    expect(planningCard.rules.join(' ')).toContain('OPEN:')
    expect(planningCard.rules.join(' ')).toContain(
      'recommended default in the decision text'
    )
    expect(planningCard.rules.join(' ')).toContain('--issue, --goal')
    expect(finishCard.rules.join(' ')).toContain(statusSentence)
    expect(finishCard.rules.join(' ')).toContain('plan.reconcile (dryRun)')

    // Across non-default seeded guides/cards, each shared sentence appears once.
    const defaultSlugs = new Set([
      'projects/agent-defaults',
      'projects/worker-defaults',
      'projects/orchestrator-defaults',
    ])
    const nonDefaultSeedEntries = systemGuidanceSeed.filter(
      (entry) => !defaultSlugs.has(entry.artifact.slug)
    )
    expect(
      nonDefaultSeedEntries
        .filter((entry) => entry.revision.bodyMarkdown.includes(statusSentence))
        .map((entry) => entry.artifact.slug)
    ).toEqual(['projects/cards/finish'])
    expect(
      nonDefaultSeedEntries
        .filter((entry) =>
          entry.revision.bodyMarkdown.includes(decisionsPrefix)
        )
        .map((entry) => entry.artifact.slug)
    ).toEqual(['projects/cards/planning', 'projects/delivery-lifecycle'])
  })
  it('every card in systemGuidanceSeed is within 120 words', () => {
    for (const entry of systemGuidanceSeed) {
      const words = [entry.revision.card.summary, ...entry.revision.card.rules]
        .join(' ')
        .split(/\s+/)
        .filter(Boolean)
      expect(
        words.length,
        `card for ${entry.artifact.slug} exceeds 120 words (${words.length})`
      ).toBeLessThanOrEqual(120)
    }
  })
  it('no seeded text contains a trigger word', () => {
    const trigger = new RegExp(
      ['ultra' + 'code', 'ultra' + 'think'].join('|'),
      'i'
    )
    for (const entry of systemGuidanceSeed) {
      expect(entry.artifact.name).not.toMatch(trigger)
      expect(entry.artifact.description).not.toMatch(trigger)
      expect(entry.revision.bodyMarkdown).not.toMatch(trigger)
      expect(entry.revision.card.summary).not.toMatch(trigger)
      for (const rule of entry.revision.card.rules) {
        expect(rule).not.toMatch(trigger)
      }
    }
  })
})
