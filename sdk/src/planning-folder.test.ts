import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  type FolderFile,
  parsePlanningFolder,
  formatPlanImportSummary,
  planDocumentKindForPath,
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
  it('classifies the planning defaults folder documents by path and heading', () => {
    const files = readFolderRecursively(
      path.resolve(
        __dirname,
        '../../plans/software-definitions-and-planning-defaults'
      )
    )
    const parsed = parsePlanningFolder(files)
    expect(
      parsed.documents
        .filter(
          (doc) => doc.path === 'runbook.md' || doc.path.startsWith('guidance/')
        )
        .map(({ path, kind, title }) => ({ path, kind, title }))
    ).toEqual([
      {
        path: 'guidance/definitions.md',
        kind: 'guidance',
        title: 'Definitions',
      },
      {
        path: 'guidance/docs.md',
        kind: 'guidance',
        title: 'Docs: agent-facing text',
      },
      {
        path: 'guidance/planning-records.md',
        kind: 'guidance',
        title: 'Planning records: agent-facing text',
      },
      {
        path: 'runbook.md',
        kind: 'runbook',
        title: 'Runbook: software definitions and planning defaults',
      },
    ])
    expect(parsed).not.toHaveProperty('attachments')
  })
  it('parses real plans/agent-delegation folder fixture', () => {
    const fixtureDir = path.resolve(__dirname, '../../plans/agent-delegation')
    const files = readFolderRecursively(fixtureDir)

    const parsed = parsePlanningFolder(files)

    // Plan title starts with "Agent delegation"
    expect(parsed.plan).not.toBeNull()
    expect(parsed.plan!.title.startsWith('Agent delegation')).toBe(true)

    // 12 phase briefs (00-11) with 00-shared-rules flagged
    const phaseBriefs = parsed.briefs.filter((b) => b.letter === null)
    expect(phaseBriefs).toHaveLength(12)
    const phaseNumbers = phaseBriefs.map((b) => b.number)
    expect(phaseNumbers).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])

    const sharedRules = phaseBriefs.find((b) => b.number === 0)
    expect(sharedRules).toBeDefined()
    expect(sharedRules!.key).toBe('00-shared-rules')
    expect(sharedRules!.isSharedRules).toBe(true)

    for (const b of parsed.briefs) {
      if (b !== sharedRules) {
        expect(b.isSharedRules).toBe(false)
      }
    }

    // Every chunks/*.md file is a child with the right parentKey
    const chunkBriefs = parsed.briefs.filter((b) =>
      b.path.startsWith('chunks/')
    )
    expect(chunkBriefs.length).toBeGreaterThan(0)
    for (const chunk of chunkBriefs) {
      expect(chunk.parentKey).not.toBeNull()
    }
    const sampleChunk = chunkBriefs.find((b) => b.key === '05a-delegations-api')
    expect(sampleChunk).toBeDefined()
    expect(sampleChunk!.parentKey).toBe('05-managed-delegation-and-routing')

    // 18 decisions, D12 accepted, D15 title without prefix
    expect(parsed.decisions).toHaveLength(18)
    const d12 = parsed.decisions.find((d) => d.number === 12)
    expect(d12).toBeDefined()
    expect(d12!.status).toBe('accepted')

    const d15 = parsed.decisions.find((d) => d.number === 15)
    expect(d15).toBeDefined()
    expect(d15!.title).toBe(
      'Compatible with T3 Code; one runtime owner per execution'
    )

    // Every report's briefKey matches a Brief or chunk key
    const allBriefKeys = new Set(parsed.briefs.map((b) => b.key))
    expect(parsed.reports.length).toBeGreaterThan(0)
    for (const report of parsed.reports) {
      expect(allBriefKeys.has(report.briefKey)).toBe(true)
    }

    // Problems: only non-brief chunk files (e.g. chunks/README.md), no chunk files without phase brief
    const missingParentProblems = parsed.problems.filter(
      (p) => p.message === 'Child brief has no parent phase brief.'
    )
    expect(missingParentProblems).toHaveLength(0)

    // chunks/README.md is the only non-matching brief name in the fixture
    expect(parsed.problems).toEqual([
      {
        path: 'chunks/README.md',
        message: 'Brief file name must be NN-slug.md or NNa-slug.md.',
      },
    ])
  })

  it('reports stable counts for plans/agent-delegation', () => {
    const files = readFolderRecursively(
      path.resolve(__dirname, '../../plans/agent-delegation')
    )
    const parsed = parsePlanningFolder(files)
    expect({
      briefs: parsed.briefs.filter((b) => !b.path.startsWith('chunks/')).length,
      children: parsed.briefs.filter((b) => b.path.startsWith('chunks/'))
        .length,
      decisions: parsed.decisions.length,
      reports: parsed.reports.length,
      documents: parsed.documents.length,
    }).toEqual({
      briefs: 12,
      children: 20,
      decisions: 18,
      reports: 21,
      documents: 15,
    })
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
        message: 'Brief file name must be NN-slug.md or NNa-slug.md.',
      },
      {
        path: 'chunks/invalid-chunk.md',
        message: 'Brief file name must be NN-slug.md or NNa-slug.md.',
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
})
