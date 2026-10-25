import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DOCS_PAGE_MODES } from '@876/projects/contracts'
import {
  DEFAULT_SECTION_CONTRACT,
  HARD_PATTERN_CODES,
  SECTION_CONTENT_CONTRACTS,
  contractForSectionKey,
  lintPatchSections,
} from '../docs.content-contracts.js'
import { DOCS_PROFILE_MAP } from '../docs.content-contracts.js'

describe('section content contracts', () => {
  it('covers every profile section key so obligations and lint cannot drift', () => {
    const keys = new Set(
      Object.values(DOCS_PROFILE_MAP).flatMap((profile) => profile.sectionKeys)
    )
    expect(keys.size).toBeGreaterThan(0)
    for (const key of keys) {
      expect(
        SECTION_CONTENT_CONTRACTS[key],
        `missing content contract for '${key}'`
      ).toBeDefined()
    }
  })

  it('keeps hard patterns on every contract', () => {
    for (const [key, contract] of Object.entries(SECTION_CONTENT_CONTRACTS)) {
      for (const code of HARD_PATTERN_CODES) {
        expect(
          contract.forbidden,
          `'${key}' dropped hard pattern '${code}'`
        ).toContain(code)
      }
    }
  })

  it('falls back to the default contract for bespoke keys', () => {
    expect(contractForSectionKey('admission-rules')).toBe(
      DEFAULT_SECTION_CONTRACT
    )
    expect(contractForSectionKey('purpose')).toBe(
      SECTION_CONTENT_CONTRACTS.purpose
    )
  })

  it('matches the storage mode CHECK to the contract enum', () => {
    const sql = readFileSync(
      join(
        import.meta.dirname,
        '..',
        '..',
        '..',
        '..',
        '..',
        'prisma',
        'migrations',
        '20261017200000_docs_purity_contract',
        'migration.sql'
      ),
      'utf8'
    )
    const match = sql.match(/CHECK \("mode" IN \(([^)]+)\)\)/)
    expect(match, 'mode CHECK missing from purity migration').toBeTruthy()
    const checked = match?.[1]
      .split(',')
      .map((mode) => mode.trim().replace(/^'|'$/g, ''))
      .sort()
    expect(checked).toEqual([...DOCS_PAGE_MODES].sort())
  })
})

describe('lintPatchSections', () => {
  const section = (bodyMarkdown: string | null, key = 'purpose') => ({
    key,
    title: 'Purpose',
    bodyMarkdown,
  })

  it('rejects task lists, plan headings, and report headings', () => {
    const pad =
      'Admission binds an execution to a native session before repository work starts. '
    const { errors, warnings } = lintPatchSections([
      section(`- [ ] ship it\n${pad}`),
      section(`# Todo\n${pad}`),
      section(`## Phase 2\n${pad}`),
      section(`Acceptance criteria\n${pad}`),
      section(`# Changed files\n${pad}`),
      section(`Tests run\n${pad}`),
      section(`**Remaining work**\n${pad}`),
    ])
    expect(errors.map((finding) => finding.code)).toEqual([
      'task-list',
      'work-heading',
      'work-heading',
      'work-heading',
      'report-heading',
      'report-heading',
      'report-heading',
    ])
    expect(warnings).toEqual([])
  })

  it('warns instead of rejecting narration, refs, and time-relative words', () => {
    const { errors, warnings } = lintPatchSections([
      section(
        'We recently shipped this change in this PR; issue PROJ-123 tracks follow-up. The endpoint was added for the migration guide.'
      ),
    ])
    expect(errors).toEqual([])
    expect(warnings.map((finding) => finding.code).sort()).toEqual([
      'change-narration',
      'delivery-deixis',
      'first-person',
      'issue-ref',
      'time-relative',
    ])
  })

  it('warns on new outside history sections but allows changelog and migration entries', () => {
    expect(
      lintPatchSections([section('The new endpoint returns a stable result.')])
        .warnings
    ).toEqual([expect.objectContaining({ code: 'new-content' })])
    expect(
      lintPatchSections([
        {
          ...section(
            'New endpoints are listed by release, with their stable behavior and any changed request or response details.'
          ),
          key: 'changelog',
        },
        {
          ...section(
            'The new config flag is introduced in version 2 and controls request validation for installations that opt into strict mode.'
          ),
          key: 'migration',
        },
      ]).warnings
    ).toEqual([])
  })

  it('rejects empty bodies but skips metadata-only null bodies', () => {
    const empty = lintPatchSections([section('   ')])
    expect(empty.errors.map((finding) => finding.code)).toEqual([
      'empty-section',
    ])
    const metaOnly = lintPatchSections([section(null)])
    expect(metaOnly.errors).toEqual([])
    expect(metaOnly.warnings).toEqual([])
  })

  it('warns outside the per-key size bounds', () => {
    const thin = lintPatchSections([section('Too short.')])
    expect(thin.warnings.map((finding) => finding.code)).toEqual([
      'thin-section',
    ])
    const oversize = lintPatchSections([
      section('x'.repeat(DEFAULT_SECTION_CONTRACT.maxChars + 1), 'custom-key'),
    ])
    expect(oversize.warnings.map((finding) => finding.code)).toEqual([
      'oversize-section',
    ])
  })

  it('accepts clean durable prose', () => {
    const { errors, warnings } = lintPatchSections([
      section(
        'Admission binds an execution to a native session before repository work starts. The check reads execution state, session bindings, and observer health, then records the decision with a reason code.'
      ),
    ])
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
  })

  it('rejects numbered checklists as work artifacts', () => {
    for (const prefix of ['1.', '23)', '+']) {
      expect(
        lintPatchSections([section(`${prefix} [ ] Publish the feature`)]).errors
      ).toEqual([expect.objectContaining({ code: 'task-list' })])
    }
  })

  it('rejects numbered and qualified work headings', () => {
    for (const title of [
      '## 1. Todo',
      '### Phase 2: implement the endpoint',
      '**Tests run** — local verification',
      'Tests run (required)',
    ])
      expect(
        lintPatchSections([{ key: 'overview', title, bodyMarkdown: null }])
          .errors
      ).toHaveLength(1)
  })

  it('ignores fenced examples while checking prose after the fence', () => {
    for (const fence of ['```', '~~~~']) {
      const body = `Document the task payload using this valid example.\n${fence}markdown\n# Todo\n1. [ ] task\nWe recently changed PR #123\n${fence}\nRecovery requires a valid session.`
      expect(lintPatchSections([section(body)])).toEqual({
        errors: [],
        warnings: [],
      })
      expect(
        lintPatchSections([section(`${body}\n## Remaining work`)]).errors
      ).toEqual([expect.objectContaining({ code: 'report-heading' })])
    }
  })

  it('does not let a shorter or different fence end an example', () => {
    const body =
      'A Markdown example follows.\n````markdown\n```\n~~~\n# Todo\n````\nA durable closing explanation.'
    expect(lintPatchSections([section(body)])).toEqual({
      errors: [],
      warnings: [],
    })
  })
})
