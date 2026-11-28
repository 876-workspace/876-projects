import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  classifyKnowledgeFile,
  parseAdrFile,
  parseGlossaryFile,
  parseGlossaryMapFile,
  parseKnowledgeFile,
} from './knowledge-files.js'

describe('classifyKnowledgeFile', () => {
  it('recognizes ADR, glossary, and glossary-map paths and ignores build/plan folders', () => {
    expect(classifyKnowledgeFile('.agents/adr/0001-use-markdoc.md')).toBe('adr')
    expect(
      classifyKnowledgeFile('apps/invoice/.agents/adr/0002-rounding.md')
    ).toBe('adr')
    expect(classifyKnowledgeFile('GLOSSARY.md')).toBe('glossary')
    expect(classifyKnowledgeFile('apps/invoice/GLOSSARY.md')).toBe('glossary')
    expect(classifyKnowledgeFile('GLOSSARY-MAP.md')).toBe('glossary-map')
    expect(classifyKnowledgeFile('.agents/adr/README.md')).toBeNull()
    expect(classifyKnowledgeFile('plans/foo/GLOSSARY.md')).toBeNull()
    expect(classifyKnowledgeFile('node_modules/pkg/GLOSSARY.md')).toBeNull()
    expect(classifyKnowledgeFile('README.md')).toBeNull()
  })
})

describe('parseAdrFile', () => {
  it('parses a minimal 1-3 sentence ADR with optional frontmatter and sections', () => {
    const content = `---
id: ksrc_019a0000000070008000000000000001
status: accepted
category: architecture
---
# Use Markdoc for documentation

We needed structured interactive tags inside product documentation without executing arbitrary JSX. We chose Markdoc over MDX because its allowlisted AST schema keeps untrusted content safe while supporting deterministic Markdown export.

## Considered options

- **MDX**: executes arbitrary JavaScript expressions and complicates static export.
- **Plain Markdown**: cannot express structured callouts or live code panels cleanly.

## Consequences

Every new tag must be registered in the SDK allowlist before docs can use it.
`
    const result = parseAdrFile('.agents/adr/0003-use-markdoc.md', content)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document).toMatchObject({
      kind: 'adr',
      path: '.agents/adr/0003-use-markdoc.md',
      stableId: 'ksrc_019a0000000070008000000000000001',
      adrNumber: 3,
      slug: 'use-markdoc',
      title: 'Use Markdoc for documentation',
      status: 'accepted',
      category: 'architecture',
      alternatives: [
        {
          option: 'MDX',
          reason:
            'executes arbitrary JavaScript expressions and complicates static export.',
        },
        {
          option: 'Plain Markdown',
          reason:
            'cannot express structured callouts or live code panels cleanly.',
        },
      ],
      consequencesMarkdown:
        'Every new tag must be registered in the SDK allowlist before docs can use it.',
    })
  })

  it('parses minimal ADR without frontmatter and defaults status to accepted', () => {
    const content = `# Keep decisions in Git

Agents need architectural choices without network calls. Decisions live in .agents/adr and sync one way into Projects so Git stays the source of truth.
`
    const result = parseAdrFile('.agents/adr/0001-git-decisions.md', content)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document.status).toBe('accepted')
    expect(result.document.alternatives).toEqual([])
    expect(result.document.consequencesMarkdown).toBe('')
  })

  it('refuses a second paragraph and more than three sentences in the decision body', () => {
    const twoParagraphs = parseAdrFile(
      '.agents/adr/0007-two-paragraphs.md',
      '# Two paragraphs\n\nFirst paragraph states the choice.\n\nSecond paragraph adds more.\n'
    )
    expect(twoParagraphs.ok).toBe(false)
    expect(twoParagraphs.errors[0]).toMatchObject({ line: 5 })
    expect(twoParagraphs.errors[0]!.reason).toContain('one short paragraph')

    const fourSentences = parseAdrFile(
      '.agents/adr/0008-four-sentences.md',
      '# Four sentences\n\nWe hit a limit. We chose a queue. It is hard to undo. It trades speed for safety.\n'
    )
    expect(fourSentences.ok).toBe(false)
    expect(fourSentences.errors[0]).toMatchObject({ line: 3 })
    expect(fourSentences.errors[0]!.reason).toContain('one to 3 sentences')

    const threeSentences = parseAdrFile(
      '.agents/adr/0009-three-sentences.md',
      '# Three sentences\n\nWe hit a limit. We chose a queue, version 1.2 of it. It trades speed for safety.\n'
    )
    expect(threeSentences.ok).toBe(true)
  })

  it('reports line and reason for bad filename, bad status, missing body, and malformed option', () => {
    const badName = parseAdrFile('.agents/adr/bad-name.md', '# Title\n\nBody.\n')
    expect(badName.ok).toBe(false)
    expect(badName.errors[0]).toMatchObject({
      path: '.agents/adr/bad-name.md',
      line: 1,
    })

    const badStatus = parseAdrFile(
      '.agents/adr/0004-bad-status.md',
      '---\nstatus: maybe\n---\n# Title\n\nBody sentence.\n'
    )
    expect(badStatus.ok).toBe(false)
    expect(badStatus.errors[0]).toMatchObject({
      path: '.agents/adr/0004-bad-status.md',
      line: 2,
    })
    expect(badStatus.errors[0]!.reason).toContain('Invalid status')

    const missingBody = parseAdrFile(
      '.agents/adr/0005-empty.md',
      '# Title only\n\n## Consequences\n\nSomething.\n'
    )
    expect(missingBody.ok).toBe(false)
    expect(missingBody.errors[0]).toMatchObject({
      line: 2,
    })
    expect(missingBody.errors[0]!.reason).toContain('Missing decision paragraph')

    const badOption = parseAdrFile(
      '.agents/adr/0006-bad-option.md',
      '# Title\n\nChoice made.\n\n## Considered options\n\n- Option without reason\n'
    )
    expect(badOption.ok).toBe(false)
    expect(badOption.errors[0]).toMatchObject({
      line: 7,
    })
  })
})

describe('parseGlossaryFile', () => {
  it('parses context, summary, terms, avoid words, and uncertain markers', () => {
    const content = `---
project: PROJ
---
# 876 Projects

Work tracking and delivery coordination across repositories and AI harnesses.

## Language

**Brief**: The single scoped assignment for a plan phase, revised in place when work changes.
_Avoid_: prompt, chunk, sub-brief.

**Execution**: One agent run attempt pinned to a specific Brief revision.
_Avoid_: worker thread, agent job.

**Walkthrough**: A step-by-step manual check script attached to a software entity (uncertain — for owner review).
`
    const result = parseGlossaryFile('GLOSSARY.md', content)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document).toMatchObject({
      kind: 'glossary',
      context: '876 Projects',
      project: 'PROJ',
      summary:
        'Work tracking and delivery coordination across repositories and AI harnesses.',
    })
    expect(result.document.terms).toEqual([
      {
        term: 'Brief',
        definition:
          'The single scoped assignment for a plan phase, revised in place when work changes.',
        avoid: ['prompt', 'chunk', 'sub-brief'],
        status: 'agreed',
        line: 10,
      },
      {
        term: 'Execution',
        definition: 'One agent run attempt pinned to a specific Brief revision.',
        avoid: ['worker thread', 'agent job'],
        status: 'agreed',
        line: 13,
      },
      {
        term: 'Walkthrough',
        definition:
          'A step-by-step manual check script attached to a software entity (uncertain — for owner review).',
        avoid: [],
        status: 'proposed',
        line: 16,
      },
    ])
  })

  it('reports line and reason for missing Language heading, code fences, duplicates, and orphan Avoid', () => {
    const noLanguage = parseGlossaryFile(
      'GLOSSARY.md',
      '# Billing\n\nShared money concepts.\n'
    )
    expect(noLanguage.ok).toBe(false)
    expect(noLanguage.errors[0]!.reason).toContain('## Language')

    const withDupAndFence = parseGlossaryFile(
      'GLOSSARY.md',
      [
        '# Billing',
        '',
        'Shared money concepts.',
        '',
        '## Language',
        '',
        '**Invoice**: A request for payment.',
        '**invoice**: Duplicate entry.',
        '```ts',
        'const x = 1',
        '```',
      ].join('\n')
    )
    expect(withDupAndFence.ok).toBe(false)
    expect(withDupAndFence.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          line: 8,
          reason: expect.stringContaining('Duplicate glossary term'),
        }),
        expect.objectContaining({
          line: 9,
          reason: expect.stringContaining('code blocks'),
        }),
      ])
    )
  })
})

describe('parseGlossaryMapFile', () => {
  it('parses markdown table and bullet glossary maps', () => {
    const content = `# 876 Monorepo Glossary Map

Each bounded context owns its own domain language file.

| Context | File | Project | Covers |
| --- | --- | --- | --- |
| Shared Platform | [GLOSSARY.md](GLOSSARY.md) | shared | Accounts, organizations, and identity |
| 876 Invoice | [apps/invoice/GLOSSARY.md](apps/invoice/GLOSSARY.md) | INV | Quotes, invoices, and receivables |
| Billing Engine | [packages/billing/GLOSSARY.md](packages/billing/GLOSSARY.md) | BILL | Ledger, rates, and priced snapshots |
`
    const result = parseKnowledgeFile('GLOSSARY-MAP.md', content)
    expect(result.ok).toBe(true)
    if (!result.ok || result.document.kind !== 'glossary-map') return
    expect(result.document.entries).toHaveLength(3)
    expect(result.document.entries[1]).toMatchObject({
      context: '876 Invoice',
      path: 'apps/invoice/GLOSSARY.md',
      project: 'INV',
      line: 8,
    })
  })

  it('reports line and reason when glossary map has no valid GLOSSARY.md paths', () => {
    const bad = parseGlossaryMapFile(
      'GLOSSARY-MAP.md',
      '# Glossary Map\n\nNo contexts listed yet.\n'
    )
    expect(bad.ok).toBe(false)
    expect(bad.errors[0]).toMatchObject({
      path: 'GLOSSARY-MAP.md',
      line: 1,
    })
  })

  it('parses every seeded ADR, GLOSSARY.md, and monorepo seed draft with zero errors and within size limits', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..')

    const projectGlossary = fs.readFileSync(
      path.join(repoRoot, 'GLOSSARY.md'),
      'utf8'
    )
    const parsedProjectGlossary = parseGlossaryFile(
      'GLOSSARY.md',
      projectGlossary
    )
    expect(parsedProjectGlossary.ok).toBe(true)
    if (parsedProjectGlossary.ok) {
      expect(parsedProjectGlossary.document.terms.length).toBeGreaterThan(0)
      expect(parsedProjectGlossary.document.terms.length).toBeLessThanOrEqual(25)
      const byTerm = new Map(
        parsedProjectGlossary.document.terms.map((t) => [t.term, t])
      )
      expect(byTerm.get('Release Unit')?.status).toBe('proposed')
      expect(byTerm.get('Teamspace')?.status).toBe('proposed')
      expect(byTerm.get('Brief')?.status).toBe('agreed')
    }

    const adrDir = path.join(repoRoot, '.agents', 'adr')
    const adrFiles = fs
      .readdirSync(adrDir)
      .filter((name) => name.endsWith('.md'))
      .sort()
    expect(adrFiles.length).toBeGreaterThan(0)
    expect(adrFiles.length).toBeLessThanOrEqual(20)
    for (const fileName of adrFiles) {
      const rel = `.agents/adr/${fileName}`
      const content = fs.readFileSync(path.join(adrDir, fileName), 'utf8')
      const parsed = parseKnowledgeFile(rel, content)
      expect(
        parsed.ok,
        `${rel} failed to parse: ${parsed.ok ? '' : JSON.stringify(parsed.errors)}`
      ).toBe(true)
    }

    const seedRoot = path.join(
      repoRoot,
      'plans',
      'software-understanding',
      'seed',
      '876'
    )
    const mapText = fs.readFileSync(
      path.join(seedRoot, 'GLOSSARY-MAP.md'),
      'utf8'
    )
    const parsedMap = parseGlossaryMapFile('GLOSSARY-MAP.md', mapText)
    expect(parsedMap.ok).toBe(true)
    if (parsedMap.ok) {
      expect(parsedMap.document.entries.map((e) => e.path)).toEqual([
        'GLOSSARY.md',
        'apps/invoice/GLOSSARY.md',
        'packages/billing/GLOSSARY.md',
      ])
    }

    for (const rel of [
      'GLOSSARY.md',
      'apps/invoice/GLOSSARY.md',
      'packages/billing/GLOSSARY.md',
    ]) {
      const content = fs.readFileSync(path.join(seedRoot, rel), 'utf8')
      const parsed = parseGlossaryFile(rel, content)
      expect(
        parsed.ok,
        `seed/876/${rel} failed to parse: ${parsed.ok ? '' : JSON.stringify(parsed.errors)}`
      ).toBe(true)
      if (parsed.ok) {
        expect(parsed.document.terms.length).toBeGreaterThan(0)
        expect(parsed.document.terms.length).toBeLessThanOrEqual(25)
      }
    }
  })
})
