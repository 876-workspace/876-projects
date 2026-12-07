import { describe, expect, it } from 'vitest'
import { ORGANIZATION_SHARED_RULES, systemGuidanceSeed } from './seed.js'
import { DOCUMENT_TEMPLATES } from './contracts.js'
import {
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'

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
  it('provides five bounded cards for publication', () => {
    const cards = systemGuidanceSeed.filter((entry) =>
      entry.artifact.slug.startsWith('projects/cards/')
    )
    expect(cards.map((entry) => entry.artifact.slug)).toEqual([
      'projects/cards/where-work-goes',
      'projects/cards/delegation',
      'projects/cards/finish',
      'projects/cards/planning',
      'projects/cards/docs-loop',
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
  it('replaces Starting a project with the first map and Documentation Runs in projects/progressive-docs', () => {
    const entry = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/progressive-docs'
    )
    expect(entry).toBeDefined()
    expect(entry?.revision.bodyMarkdown).toContain(
      '## Starting on a repository: the first map'
    )
    expect(entry?.revision.bodyMarkdown).toContain('## Documentation Runs')
    expect(entry?.revision.bodyMarkdown).not.toContain('## Starting a project')
  })
  it('installs titles, writing for readers and where a page lives in projects/progressive-docs, after What counts as a feature', () => {
    const body = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/progressive-docs'
    )!.revision.bodyMarkdown
    const order = [
      '## What counts as a feature',
      '## Titles and menu labels',
      '## Writing for readers',
      '## Where a page lives',
      '## What it does, the rules it follows, how it is built',
    ].map((heading) => body.indexOf(heading))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(body).toContain(
      '- Keep titles under 65 characters. If the title is longer than four words, also set sidebarLabel: 1 to 4 words, at most 35 characters ("API quickstart" for "Create and send your first invoice").'
    )
    expect(body).toContain(
      '  Wrong: "GET /api/delivery/fleet"              Right: "Retrieve fleet status"'
    )
    expect(body).toContain(
      '- If the code does something nobody decided, describe what it does and add an open question. Do not invent a reason.'
    )
    expect(body).toContain(
      "An API reference lists only what callers outside the app can call. Routes that only the app's own pages call are documented under For maintainers, with audience: internal."
    )
  })
  it('contains harnesses/codex/goal with kind harness-guide and codex applicability', () => {
    const entry = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'harnesses/codex/goal'
    )
    expect(entry).toBeDefined()
    expect(entry?.artifact.kind).toBe('harness-guide')
    expect(entry?.revision.applicability.harnesses).toEqual(['codex'])
    expect(entry?.revision.card.summary).toBe(
      "When Codex works on a Brief, it first creates a Codex goal for the Brief's objective, so it keeps working until the objective is met or truly blocked."
    )
  })
  it('contains the four preferences/* slugs with exact summaries', () => {
    const expected = [
      {
        slug: 'preferences/phase-naming',
        summary:
          'Name plan phases "Phase 1", "Phase 2", and so on; child Briefs of a phase are "Phase 1a", "Phase 1b".',
      },
      {
        slug: 'preferences/titles',
        summary:
          'Titles name the thing in plain sentence case, about 80 characters at most, never cut mid-word, with no keys or prefixes.',
      },
      {
        slug: 'preferences/writing-style',
        summary:
          'Write plainly and precisely: short sentences, concrete names, no filler. The reader may be a person or a less capable model.',
      },
      {
        slug: 'preferences/brief-detail',
        summary:
          'Plans and Briefs carry every design choice, contract, decision and answered question, so a worker never has to rediscover or guess them.',
      },
    ]
    for (const pref of expected) {
      const entry = systemGuidanceSeed.find(
        (e) => e.artifact.slug === pref.slug
      )
      expect(entry).toBeDefined()
      expect(entry?.artifact.kind).toBe('preference')
      expect(entry?.revision.card.summary).toBe(pref.summary)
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
  it('seeds projects/release-notes as a recommended rule for release work intent', () => {
    const entry = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/release-notes'
    )
    expect(entry).toBeDefined()
    expect(entry?.artifact.kind).toBe('rule')
    expect(entry?.revision.enforcement).toBe('recommended')
    expect(entry?.revision.applicability.workIntents).toEqual(['release'])
    expect(entry?.revision.bodyMarkdown).toContain('# Writing release notes')
    expect(entry?.revision.bodyMarkdown).toContain(
      '`projects_read resource release_notes`'
    )
  })
  it('ORCHESTRATOR_INSTRUCTIONS contains the runbook and shared rules sentence', () => {
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'Every delegated delivery has a runbook and shared rules.'
    )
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
      'Server transitions only advance forward when triggered by finalize or webhooks; they never revert failed work, and merges without the GitHub App do not close Issues automatically. Close merged and non-PR work yourself, and move stopped or undelivered Issues back to To do before ending.'
    const decisionsPrefix = 'Starting implementation accepts agreed Decisions'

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
  it('seeds projects/delivery-lifecycle as a mandatory organization-scoped shared rule with all five points and read/skip triggers', () => {
    const entry = systemGuidanceSeed.find(
      (e) => e.artifact.slug === 'projects/delivery-lifecycle'
    )
    expect(entry).toBeDefined()
    expect(ORGANIZATION_SHARED_RULES.has('projects/delivery-lifecycle')).toBe(
      true
    )
    expect(entry?.artifact.kind).toBe('rule')
    expect(entry?.artifact.scopeType).toBe('organization')
    expect(entry?.artifact.scopeId).toBeNull()
    expect(entry?.revision.enforcement).toBe('mandatory')
    expect(entry?.revision.applicability.workIntents).toEqual([])
    const body = entry!.revision.bodyMarkdown
    expect(body).toContain('**Read when:**')
    expect(body).toContain('**Skip when:**')
    expect(body).toContain('--issue')
    expect(body).toContain('--goal')
    expect(body).toContain('Merging is acceptance; close merged work yourself.')
    expect(body).toContain('eight76 run finalize --run <id> --pr <url>')
    expect(body).toContain('In review only while a pull request is open')
    expect(body).toContain('Check statuses before ending a session.')
    expect(body).toContain('Split partial delivery.')
    expect(body).not.toContain('Statuses flow on their own')
    expect(body).toContain('Starting implementation accepts agreed Decisions')
    expect(body).toContain('An open Decision blocks only its own part')
    expect(body).toContain('projects/brief-blocked-by-decision')
    expect(body).toContain('--allow-open-decisions')
    expect(body).toContain('allowOpenDecisions: true')
    expect(body).toContain('plan.reconcile')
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
  it('marks projects/planning-folder and projects/progressive-docs as mandatory for organization scope', () => {
    for (const slug of [
      'projects/planning-folder',
      'projects/progressive-docs',
    ]) {
      const entry = systemGuidanceSeed.find((e) => e.artifact.slug === slug)
      expect(entry).toBeDefined()
      expect(entry?.artifact.scopeType).toBe('organization')
      expect(entry?.artifact.scopeId).toBeNull()
      expect(entry?.revision.enforcement).toBe('mandatory')
    }
  })

  it('tells agents which findings become Issues', () => {
    const body = (slug: string) =>
      systemGuidanceSeed.find((entry) => entry.artifact.slug === slug)!.revision
        .bodyMarkdown
    const rule = body('projects/work-management')
    expect(rule).toContain('## Issue eligibility')
    for (const finding of [
      'Host configuration or permissions, low memory or disk',
      'Quota or usage running out',
      'Failed check or test with an unknown cause',
      'Confirmed defect in software the Project owns',
    ])
      expect(rule).toContain(finding)
    const card = body('projects/cards/where-work-goes')
    expect(card).toContain('Confirmed defect outside your scope')
    expect(card).toContain('never an issue')
    expect(card).not.toContain('Out-of-scope bug: separate issue')
    expect(body('projects/agent-defaults')).toContain(
      'independently meaningful deliverable'
    )
    expect(body('projects/workflows')).not.toContain(
      'otherwise the session creates one'
    )
  })
  it('defines Issue summary writing rules and examples in projects/writing', () => {
    const entry = systemGuidanceSeed.find(
      (item) => item.artifact.slug === 'projects/writing'
    )
    expect(entry).toBeDefined()
    const body = entry!.revision.bodyMarkdown
    expect(body).toContain('## Issue summaries')
    expect(body).toContain('~140 characters')
    expect(body).toContain('"X does Y instead of Z"')
    expect(body).toContain('"Adds X so Y"')
    expect(body).toContain(
      'No dates, keys, file paths, model names or evidence; those go in the description.'
    )
    expect(body).toContain('| Wrong | Right | Why |')
    expect(body).toContain(
      'Invoice totals drop the shipping line instead of adding it when tax is zero.'
    )
    expect(body).toContain(
      'Adds a balance filter to the customer list so finance can find overdue accounts.'
    )
    expect(body).toContain('## Two layers: surface fields vs engineering specs')
    expect(body).toContain('## Common gaps: wrong and right')
    expect(body).toContain('## Plan vs Runbook boundary')
    const templatesBody = systemGuidanceSeed.find(
      (item) => item.artifact.slug === 'projects/templates'
    )!.revision.bodyMarkdown
    expect(templatesBody).toContain('## Brief (code-level guidance standard)')
    expect(templatesBody).toContain('Target design')
    expect(templatesBody).toContain('Patterns to copy')
    expect(templatesBody).toContain('How it works now')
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
