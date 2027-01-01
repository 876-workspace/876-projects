import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  type FolderFile,
  isPlanPhaseName,
  parsePlanningFolder,
  formatPlanImportSummary,
  planDocumentKindForPath,
  stripFileHeaderMetadata,
  acceptedDecisionsProblem,
  decisionPhaseNumbers,
  mergeAcceptedDecisionProblems,
} from './planning-folder'

function readFolderRecursively(
  dir: string,
  baseDir: string = dir
): FolderFile[] {
  const files: FolderFile[] = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...readFolderRecursively(fullPath, baseDir))
    } else {
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/')
      if (!relPath.startsWith('tools/')) {
        files.push({
          path: relPath,
          content: fs.readFileSync(fullPath, 'utf8'),
        })
      }
    }
  }
  return files
}

describe('planning folder parser', () => {
  it('classifies all supported document paths and renders document import outcomes', () => {
    expect(
      [
        'runbook.md',
        'guidance/a.md',
        'research/a.md',
        'verification/a.md',
        'references/a.txt',
        'notes.csv',
      ].map(planDocumentKindForPath)
    ).toEqual([
      'runbook',
      'guidance',
      'research',
      'verification',
      'reference',
      'other',
    ])
    expect(
      formatPlanImportSummary('work', [], [], {
        documents: {
          created: 1,
          updated: 2,
          unchanged: 3,
          notUploaded: [{ path: 'a.png', reason: 'Not a text file.' }],
        },
        skippedTools: 4,
      })
    ).toBe(
      'Imported work: 0 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.\nDocuments: 1 new, 2 updated, 3 unchanged.\nSkipped: 4 files under tools/.\nNot uploaded: a.png. Not a text file.'
    )
  })
  it('parses front matter on brief, decision and report', () => {
    const files: FolderFile[] = [
      {
        path: 'briefs/05-x.md',
        content: '# Phase 5',
      },
      {
        path: 'briefs/05a-test.md',
        content: `---
size: small
parent: 05-x
parentSections: [Contracts, Steps]
scopePaths: [sdk/src/planning-folder.ts]
forbiddenPaths: [apps/api/**]
dependsOn: [05-base]
---

# Test Brief

Body content.`,
      },
      {
        path: 'decisions/D04-superseding.md',
        content: `---
status: accepted
supersedes: D03
---

# D04 — Superseding Decision

## Context
Some context.

## Decision
We decide something.

## Rationale
Because it makes sense.

## Alternatives considered
Do nothing.

## Consequences
Things improve.

## Verification
Run tests.`,
      },
      {
        path: 'reports/05a-test-report.md',
        content: `---
status: complete
result: All tests passed
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T12:00:00Z
ended: 2026-11-09T12:40:00Z
attempt: 2
---

# Report Content`,
      },
    ]

    const parsed = parsePlanningFolder(files)
    expect(parsed.problems).toHaveLength(0)

    // Brief checks
    const childBrief = parsed.briefs.find((b) => b.key === '05a-test')
    expect(childBrief).toBeDefined()
    expect(childBrief!.size).toBe('small')
    expect(childBrief!.parentKey).toBe('05-x')
    expect(childBrief!.parentSections).toEqual(['Contracts', 'Steps'])
    expect(childBrief!.scopePaths).toEqual(['sdk/src/planning-folder.ts'])
    expect(childBrief!.forbiddenPaths).toEqual(['apps/api/**'])
    expect(childBrief!.dependsOn).toEqual(['05-base'])
    expect(childBrief!.title).toBe('Test Brief')
    expect(childBrief!.body).toBe('\n# Test Brief\n\nBody content.')

    // Decision checks
    const decision = parsed.decisions.find((d) => d.number === 4)
    expect(decision).toBeDefined()
    expect(decision!.status).toBe('accepted')
    expect(decision!.supersedes).toBe(3)
    expect(decision!.title).toBe('Superseding Decision')
    expect(decision!.sections.context).toBe('Some context.')
    expect(decision!.sections.decision).toBe('We decide something.')
    expect(decision!.sections.rationale).toBe('Because it makes sense.')
    expect(decision!.sections.alternatives).toBe('Do nothing.')
    expect(decision!.sections.consequences).toBe('Things improve.')
    expect(decision!.sections.verification).toBe('Run tests.')

    // Report checks
    const report = parsed.reports.find((r) => r.briefKey === '05a-test')
    expect(report).toBeDefined()
    expect(report!.status).toBe('complete')
    expect(report!.result).toBe('All tests passed')
    expect(report!.worker).toEqual({
      harness: 'agy',
      account: 'agy2',
      model: 'gemini-3.8-flash-high',
      effort: 'high',
    })
    expect(report!.started).toBe('2026-11-09T12:00:00Z')
    expect(report!.ended).toBe('2026-11-09T12:40:00Z')
    expect(report!.attempt).toBe(2)
    expect(report!.body).toBe('\n# Report Content')
  })

  it('reports exact problem message for bad brief file name', () => {
    const files: FolderFile[] = [
      {
        path: 'briefs/bad-brief-name.md',
        content: '# Invalid Brief',
      },
      {
        path: 'chunks/invalid-chunk.md',
        content: '# Invalid Chunk',
      },
    ]

    const parsed = parsePlanningFolder(files)
    expect(parsed.briefs).toHaveLength(0)
    expect(parsed.problems).toEqual([
      {
        path: 'briefs/bad-brief-name.md',
        message:
          'Brief file name must be NN-slug.md, NNa-slug.md, or NN-slug.notes.md.',
      },
      {
        path: 'chunks/invalid-chunk.md',
        message:
          'Brief file name must be NN-slug.md, NNa-slug.md, or NN-slug.notes.md.',
      },
    ])
  })

  it('reports problem when child brief has no parent phase brief', () => {
    const files: FolderFile[] = [
      {
        path: 'briefs/09a-child.md',
        content: '# Child Brief',
      },
    ]

    const parsed = parsePlanningFolder(files)
    expect(parsed.briefs).toHaveLength(1)
    expect(parsed.briefs[0].parentKey).toBeNull()
    expect(parsed.problems).toEqual([
      {
        path: 'briefs/09a-child.md',
        message: 'Child brief has no parent phase brief.',
      },
    ])
  })

  it('handles manifest.json, documents and skipped tools', () => {
    const files: FolderFile[] = [
      {
        path: 'manifest.json',
        content: JSON.stringify({ version: 1, name: 'plan-test' }),
      },
      {
        path: 'guidance/card.md',
        content: 'Guidance content',
      },
      {
        path: 'notes.txt',
        content: 'Top-level note',
      },
      {
        path: 'tools/ignore.sh',
        content: '#!/bin/bash',
      },
    ]

    const parsed = parsePlanningFolder(files)
    expect(parsed.manifest).toEqual({ version: 1, name: 'plan-test' })
    expect(parsed.documents).toHaveLength(2)
    expect(parsed.documents.map((a) => a.path)).toEqual([
      'guidance/card.md',
      'notes.txt',
    ])
    expect(parsed.skippedTools).toBe(1)
    expect(parsed).not.toHaveProperty('attachments')
    expect(parsed.problems).toHaveLength(0)
  })

  it('reports problem on invalid manifest.json', () => {
    const files: FolderFile[] = [
      {
        path: 'manifest.json',
        content: '{ invalid json',
      },
    ]

    const parsed = parsePlanningFolder(files)
    expect(parsed.manifest).toBeNull()
    expect(parsed.problems).toHaveLength(1)
    expect(parsed.problems[0].path).toBe('manifest.json')
  })

  it('parses Goal from plan.md Goal: line, table row, and manifest.json string or object', () => {
    const fromLine = parsePlanningFolder([
      {
        path: 'plan.md',
        content: '# Database foundations (PROJ-276)\n\nGoal: status-flows-up\n',
      },
    ])
    expect(fromLine.goal).toEqual({ key: 'status-flows-up', name: null })
    expect(fromLine.issueKey).toBe('PROJ-276')

    const fromNameLine = parsePlanningFolder([
      {
        path: 'plan.md',
        content: '# Some Plan\n\n**Goal:** Finished plans show as finished\n',
      },
    ])
    expect(fromNameLine.goal).toEqual({
      key: null,
      name: 'Finished plans show as finished',
    })
    expect(fromNameLine.issueKey).toBeNull()

    const fromBoldValueAndSegment = parsePlanningFolder([
      {
        path: 'plan.md',
        content: '# Plan\n\nIssue: PROJ-278 · Goal: **Status Flows Up**\n',
      },
    ])
    expect(fromBoldValueAndSegment.goal).toEqual({
      key: null,
      name: 'Status Flows Up',
    })

    const fromTable = parsePlanningFolder([
      {
        path: 'plan.md',
        content: [
          '# Plan Title',
          '',
          '| Field | Value |',
          '| --- | --- |',
          '| Goal | `billing-v2` |',
          '',
          '| Goal | Status |',
          '| --- | --- |',
          '| Ignore header | open |',
        ].join('\n'),
      },
    ])
    expect(fromTable.goal).toEqual({ key: 'billing-v2', name: null })

    const headerOnlyTable = parsePlanningFolder([
      {
        path: 'plan.md',
        content: [
          '# Plan Title',
          '',
          '| Goal | Status |',
          '| --- | --- |',
          '| Ship v1 | open |',
        ].join('\n'),
      },
    ])
    expect(headerOnlyTable.goal).toBeNull()

    const fromManifestString = parsePlanningFolder([
      {
        path: 'plan.md',
        content: '# Plan (PROJ-10)\n\nGoal: ignored-because-manifest\n',
      },
      {
        path: 'manifest.json',
        content: JSON.stringify({
          goal: 'Agent Context Not Tool List',
          issue: 'PROJ-99',
        }),
      },
    ])
    expect(fromManifestString.goal).toEqual({
      key: null,
      name: 'Agent Context Not Tool List',
    })
    expect(fromManifestString.issueKey).toBe('PROJ-99')

    const fromManifestObject = parsePlanningFolder([
      {
        path: 'plan.md',
        content: '# Plan',
      },
      {
        path: 'manifest.json',
        content: JSON.stringify({
          goal: { key: 'status-flows-up', name: 'Status flows up' },
        }),
      },
    ])
    expect(fromManifestObject.goal).toEqual({
      key: 'status-flows-up',
      name: 'Status flows up',
    })

    const ignoresCodeBlockAndDash = parsePlanningFolder([
      {
        path: 'plan.md',
        content: [
          '# Plan',
          '',
          '```markdown',
          'Goal: inside-fence',
          '```',
          '',
          '| Field | Value |',
          '| --- | --- |',
          '| Goal | — |',
        ].join('\n'),
      },
    ])
    expect(ignoresCodeBlockAndDash.goal).toBeNull()
  })

  it('parses companion briefs/NN-slug.notes.md files and skips the read-brief-first lead-in', () => {
    const parsed = parsePlanningFolder([
      {
        path: 'briefs/05-one-brief.md',
        content: '# Phase 5: One Brief',
      },
      {
        path: 'briefs/05-one-brief.notes.md',
        content: [
          '# Notes for 05-one-brief',
          '',
          'Read `05-one-brief.md` first.',
          '',
          '## 2026-11-24 [continuation] (r2)',
          '### Done',
          '- Added revisions',
          '',
          '## 2026-11-24 [blocker] (r2) Waiting on review',
          'Need sign-off on API route.',
        ].join('\n'),
      },
    ])
    expect(parsed.problems).toEqual([])
    expect(parsed.notes).toEqual([
      {
        path: 'briefs/05-one-brief.notes.md',
        briefKey: '05-one-brief',
        kind: 'continuation',
        briefRevision: 2,
        date: '2026-11-24',
        title: null,
        ref: null,
        resolved: false,
        body: '### Done\n- Added revisions',
      },
      {
        path: 'briefs/05-one-brief.notes.md',
        briefKey: '05-one-brief',
        kind: 'blocker',
        briefRevision: 2,
        date: '2026-11-24',
        title: 'Waiting on review',
        ref: null,
        resolved: false,
        body: '**Waiting on review**\n\nNeed sign-off on API route.',
      },
    ])
  })

  it('preserves exported fenced continuation notes containing ## Ended headings, inner tildes, ref, and resolved state (Item 9)', () => {
    const parsed = parsePlanningFolder([
      { path: 'briefs/05-one-brief.md', content: '# Phase 5: One Brief' },
      {
        path: 'briefs/05-one-brief.notes.md',
        content: [
          '# Notes for 05-one-brief',
          '',
          'Read `05-one-brief.md` first.',
          '',
          '## 2026-11-24 [continuation] (r2) ref:pnote_123',
          '',
          '~~~~~note',
          '## Ended: failed',
          '',
          '~~~~',
          'inner fence',
          '~~~~',
          '~~~~~',
          '',
          '## 2026-11-24 [blocker] (r2) resolved ref:pnote_456',
          '',
          '~~~~note',
          'Waiting on API review.',
          '~~~~',
        ].join('\n'),
      },
    ])
    expect(parsed.problems).toEqual([])
    expect(parsed.notes).toHaveLength(2)
    expect(parsed.notes[0]).toMatchObject({
      kind: 'continuation',
      briefRevision: 2,
      ref: 'pnote_123',
      resolved: false,
      body: '## Ended: failed\n\n~~~~\ninner fence\n~~~~',
    })
    expect(parsed.notes[1]).toMatchObject({
      kind: 'blocker',
      briefRevision: 2,
      ref: 'pnote_456',
      resolved: true,
      body: 'Waiting on API review.',
    })
  })

  it('does not falsely mark notes resolved when a hand-written title mentions the word resolved (Item 9)', () => {
    const parsed = parsePlanningFolder([
      { path: 'briefs/05-one-brief.md', content: '# Phase 5: One Brief' },
      {
        path: 'briefs/05-one-brief.notes.md',
        content: [
          '# Notes for 05-one-brief',
          '',
          '## 2026-11-24 [blocker] (r1) Waiting for DNS to be resolved',
          'Still blocked until ops finishes DNS.',
          '',
          '## 2026-11-24 [progress] (r1) Cache bug resolved',
          'Deployed cache invalidation fix.',
          '',
          '## 2026-11-24 [blocker] (r1) [resolved] Waiting on schema review',
          'Owner approved.',
        ].join('\n'),
      },
    ])
    expect(parsed.problems).toEqual([])
    expect(parsed.notes).toHaveLength(3)
    expect(parsed.notes[0]).toMatchObject({
      kind: 'blocker',
      title: 'Waiting for DNS to be resolved',
      resolved: false,
    })
    expect(parsed.notes[1]).toMatchObject({
      kind: 'progress',
      title: 'Cache bug resolved',
      resolved: false,
    })
    expect(parsed.notes[2]).toMatchObject({
      kind: 'blocker',
      title: 'Waiting on schema review',
      resolved: true,
    })
  })

  it('refuses ambiguous duplicate parentless briefs and their ambiguous children without guessing alphabetically (Item 19)', () => {
    const parsed = parsePlanningFolder([
      { path: 'briefs/05-alpha.md', content: '# Phase 5 Alpha' },
      { path: 'briefs/05-beta.md', content: '# Phase 5 Beta' },
      { path: 'briefs/05a-child.md', content: '# Phase 5a Child' },
    ])
    // Neither duplicate top-level brief nor its ambiguous child is imported as a parentless phase root.
    expect(parsed.briefs).toEqual([])
    expect(parsed.problems).toEqual([
      {
        path: 'briefs/05-alpha.md',
        message:
          'Phase 05 has more than one top-level brief (briefs/05-alpha.md, briefs/05-beta.md). One Brief per phase is allowed; keep one file and use child briefs (05a-slug.md) for splits.',
      },
      {
        path: 'briefs/05-beta.md',
        message:
          'Phase 05 has more than one top-level brief (briefs/05-alpha.md, briefs/05-beta.md). One Brief per phase is allowed; keep one file and use child briefs (05a-slug.md) for splits.',
      },
      {
        path: 'briefs/05a-child.md',
        message:
          'Child brief parent is ambiguous because phase 05 has duplicate top-level briefs.',
      },
    ])
  })

  it('reads front matter title for headingless Briefs and preserves exact body without spurious leading newlines (R3-S4)', () => {
    const parsed = parsePlanningFolder([
      {
        path: 'briefs/01-headingless.md',
        content: [
          '---',
          'title: "API Brief: No Heading #1"',
          'scopePaths:',
          '  - apps/api/src/a.ts',
          '---',
          'Body with no H1 heading.',
        ].join('\n'),
      },
      {
        path: 'briefs/02-with-heading.md',
        content: [
          '---',
          'scopePaths:',
          '  - apps/api/src/b.ts',
          '---',
          '# Heading Title',
          '',
          'Body immediately after front matter.',
        ].join('\n'),
      },
    ])
    expect(parsed.problems).toEqual([])
    expect(parsed.briefs[0]).toMatchObject({
      key: '01-headingless',
      title: 'API Brief: No Heading #1',
      body: 'Body with no H1 heading.',
      scopePaths: ['apps/api/src/a.ts'],
    })
    expect(parsed.briefs[1]).toMatchObject({
      key: '02-with-heading',
      title: 'Heading Title',
      body: '# Heading Title\n\nBody immediately after front matter.',
      scopePaths: ['apps/api/src/b.ts'],
    })
  })

  it('extracts plan phase names, brief objective and scopePaths, and strips file-only header metadata', () => {
    const planMd = `# Fleet account plans

Project: PROJ
Issue: PROJ-699
Goal: Providers and plans

## Summary

Show each account's catalogue plan.

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| Phase 1 | Plan detection in the daemon | PROJ-701 | \`briefs/01-plan-detection.md\` |
| Phase 2 | Catalogue plan on the account | PROJ-699 | \`briefs/02-catalogue-plan.md\` |
`
    const briefMd = `# Detect each account's plan in the daemon

Issue: PROJ-701 · Plan: Fleet account plans, Phase 1 · Worker: Gemini Neon high

## Objective

The daemon sends a normalized plan label read only from non-secret metadata.

## Scope

- \`cli/src/daemon/account-profile.ts\`
- \`cli/src/daemon/plan-label.ts\` (new)
- \`AGENTS.md\` and \`.agents/rules/**\`

## Target design

Normalize provider labels into shared catalogue keys.
`
    const parsed = parsePlanningFolder([
      { path: 'plan.md', content: planMd },
      { path: 'briefs/01-plan-detection.md', content: briefMd },
    ])
    expect(parsed.plan?.phaseNames).toEqual({
      1: 'Plan detection in the daemon',
      2: 'Catalogue plan on the account',
    })
    expect(parsed.briefs[0]?.objective).toBe(
      'The daemon sends a normalized plan label read only from non-secret metadata.'
    )
    expect(parsed.briefs[0]?.scopePaths).toEqual([
      'cli/src/daemon/account-profile.ts',
      'cli/src/daemon/plan-label.ts',
      'AGENTS.md',
      '.agents/rules/**',
    ])
    expect(stripFileHeaderMetadata(planMd)).toMatch(/^## Summary\n/)
    expect(stripFileHeaderMetadata(briefMd)).toMatch(/^## Objective\n/)
  })
})

describe('the phase table of a plan', () => {
  const phases = (table: string) =>
    parsePlanningFolder([
      { path: 'plan.md', content: `# Plan\n\n## Phases\n\n${table}\n` },
    ]).plan

  it('reads Issues, and no name, from Phase | Issue | Brief | Who', () => {
    const plan = phases(`| Phase | Issue | Brief | Who |
| --- | --- | --- | --- |
| Phase 1 | CRM-308 | \`briefs/01-editor.md\` | Claude Duet |
| Phase 7 | none | \`briefs/07-documentation.md\` | A writer |`)

    expect(plan?.phaseIssueKeys).toEqual({ 1: ['CRM-308'] })
    expect(plan?.phaseNames).toBeUndefined()
  })

  it('finds the columns by their headings, wherever they are', () => {
    const plan = phases(`| Phase | Brief | Issues | Title |
| --- | --- | --- | --- |
| 1 | \`briefs/01-a.md\` | INV-651 to INV-654 | Stock counts |
| 2 | \`briefs/02-b.md\` | INV-7, INV-9 and \`INV-11\` | INV-7 |
| 3 | \`briefs/03-c.md\` | — | n/a |`)

    expect(plan?.phaseIssueKeys).toEqual({
      1: ['INV-651', 'INV-652', 'INV-653', 'INV-654'],
      2: ['INV-7', 'INV-9', 'INV-11'],
    })
    expect(plan?.phaseNames).toEqual({ 1: 'Stock counts' })
  })

  it("reads this plan's Phase | Name | Issue | Starts after | Brief", () => {
    const plan = phases(`| Phase | Name | Issue | Starts after | Brief |
| --- | --- | --- | --- | --- |
| 1 | Handoff state | PROJ-1386 | None | \`briefs/01-state.md\` |
| 2 | Outside pull requests | PROJ-1389 | 1 | \`briefs/02-outside.md\` |`)

    expect(plan?.phaseNames).toEqual({
      1: 'Handoff state',
      2: 'Outside pull requests',
    })
    expect(plan?.phaseIssueKeys).toEqual({
      1: ['PROJ-1386'],
      2: ['PROJ-1389'],
    })
  })

  it('keeps the second column as the name without a heading row', () => {
    const plan = phases(`| 1 | Records |
| 2 | none |`)

    expect(plan?.phaseNames).toEqual({ 1: 'Records' })
    expect(plan?.phaseIssueKeys).toBeUndefined()
  })

  it.each([
    ['CRM-1', false],
    ['CRM-1, CRM-2', false],
    ['INV-651 to INV-654', false],
    ['none', false],
    ['—', false],
    ['-', false],
    ['N/A', false],
    ['`briefs/01-a.md`', false],
    ['plans/example/briefs/01-a.md', false],
    ['Repair CRM-1', true],
    ['Add and remove', true],
  ])('takes %s as a name: %s', (value, expected) =>
    expect(isPlanPhaseName(value)).toBe(expected)
  )
})

describe('phases and status words of a Decision', () => {
  const decisionFile = (head: string, number = 5) => ({
    path: `decisions/D0${number}-approval.md`,
    content: `${head}# Approval\n\n## Decision\nOne approval.`,
  })
  const parse = (head: string) =>
    parsePlanningFolder([decisionFile(head)]).decisions[0]!
  const withPhases = (value: string) => `---\nphases: ${value}\n---\n`

  it.each([
    ['2', [2]],
    ['[5, 2, 2]', [2, 5]],
    ['all', []],
  ])('reads phases: %s', (value, expected) => {
    expect(parse(withPhases(value)).phases).toEqual(expected)
  })

  it('reports a phase value it cannot read and keeps the others', () => {
    const parsed = parsePlanningFolder([decisionFile(withPhases('[2, later]'))])
    expect(parsed.decisions[0]!.phases).toEqual([2])
    expect(parsed.problems).toEqual([
      {
        path: 'decisions/D05-approval.md',
        message:
          '"later" in phases was not understood. Use a phase number, a list of numbers or all.',
      },
    ])
  })

  const phasesFor = (body: string, head = '') =>
    decisionPhaseNumbers(
      parse(head),
      [{ number: 3, body }],
      'dependable-agent-work'
    )

  it.each([
    'Follow D05.',
    'Read `decisions/D05-approval.md` first.',
    'Read [it](../decisions/D05-approval.md).',
    'Read `plans/dependable-agent-work/decisions/D05-approval.md`.',
  ])('takes the phase of a Brief that says: %s', (body) => {
    expect(phasesFor(body)).toEqual([3])
  })

  it.each([
    'Read `plans/another-plan/decisions/D05-approval.md`.',
    'Read `../another-plan/decisions/D05-approval.md`.',
    'This replaces D05 of `another-plan`.',
    'Read `decisions/D05-something-else.md`.',
    'Nothing about D050 or MD05.',
    '```\nD05\n```',
  ])('takes no phase from a Brief that says: %s', (body) => {
    expect(phasesFor(body)).toEqual([])
  })

  it('lets the phases of the file win over the Briefs', () => {
    expect(phasesFor('Follow D05.', withPhases('[7]'))).toEqual([7])
    expect(phasesFor('Follow D05.', withPhases('all'))).toEqual([])
  })

  it.each([
    ['proposed', 'proposed', undefined],
    ['Agreed', 'proposed', undefined],
    ['open', 'proposed', 'open-question'],
    ['accepted as the default, open to the owner', 'proposed', 'open-question'],
    ['ACCEPTED', 'accepted', undefined],
    ['rejected', 'rejected', undefined],
    ['superseded by D06', 'superseded', undefined],
  ])('reads the status %s', (words, status, kind) => {
    for (const head of [
      `---\nstatus: ${words}\n---\n`,
      `Status: ${words}\n\n`,
      `## Status\n\n${words}\n\n`,
    ]) {
      const parsed = parsePlanningFolder([decisionFile(head)])
      expect(parsed.decisions[0]).toMatchObject({ status })
      expect(parsed.decisions[0]!.kind).toBe(kind)
      expect(parsed.problems).toEqual([])
    }
  })

  it('reports a status word it does not know and imports as proposed', () => {
    const parsed = parsePlanningFolder([decisionFile('Status: draft\n\n')])
    expect(parsed.decisions[0]!.status).toBe('proposed')
    expect(parsed.problems[0]!.message).toContain('"draft"')
  })

  it.each([['status: open\nphases: [2'], ['phases 2'], ['- open']])(
    'reports front matter it cannot read: %s',
    (block) => {
      const parsed = parsePlanningFolder([decisionFile(`---\n${block}\n---\n`)])
      expect(parsed.problems).toEqual([
        {
          path: 'decisions/D05-approval.md',
          message: expect.stringContaining('front matter could not be read'),
        },
      ])
    }
  )

  it('imports only the first of two files with one number', () => {
    const named = (name: string, head = '') => ({
      path: `decisions/${name}.md`,
      content: `${head}# ${name}\n`,
    })
    const parsed = parsePlanningFolder([
      named('D05-b'),
      named('D05-a'),
      // Renumbered, so its record exists: it keeps D07 over the new file.
      named('D08-renamed', '---\nid: D07\n---\n'),
      named('D07-new'),
    ])
    expect(parsed.decisions.map((d) => d.path)).toEqual([
      'decisions/D05-a.md',
      'decisions/D08-renamed.md',
    ])
    expect(parsed.problems.map((p) => p.path).sort()).toEqual([
      'decisions/D05-b.md',
      'decisions/D07-new.md',
    ])
  })

  it('adds up the accepted files of an import sent in groups', () => {
    const other = { path: 'plan.md', message: 'kept' }
    expect(
      mergeAcceptedDecisionProblems([
        acceptedDecisionsProblem(2),
        other,
        acceptedDecisionsProblem(2),
      ])
    ).toEqual([other, acceptedDecisionsProblem(4)])
  })
})
