import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  mapReviewVerdict,
  parseOrchestratorReviews,
} from './planning-folder-review'
import { parsePlanningFolder } from './planning-folder'

describe('parseOrchestratorReviews', () => {
  it('1. parses the brief example into one review, one finding and one verified correction', () => {
    const markdown = `
# Phase report

## Outcome
Done.

## Orchestrator review (attempt 1)

Verdict: accepted with fixes
### Findings
F01 — Tool-count assertions out of date · minor · missing-test · cause: implementation
Evidence: mcp/src/server.test.ts
Required fix: update counts.
### Corrections
C01 — addresses F01 · Sonnet low · status verified
`

    const reviews = parseOrchestratorReviews(markdown)
    expect(reviews).toEqual([
      {
        attempt: 1,
        verdict: 'accepted',
        summary: '',
        findings: [
          {
            label: 'F01',
            title: 'Tool-count assertions out of date',
            severity: 'minor',
            category: 'missing-test',
            cause: 'implementation',
            evidence: ['mcp/src/server.test.ts'],
            requiredFix: 'update counts.',
          },
        ],
        corrections: [
          {
            label: 'C01',
            addresses: ['F01'],
            worker: 'Sonnet low',
            status: 'verified',
          },
        ],
        problems: [],
      },
    ])
  })

  it('2. parses two attempts in one report, a review with only Verdict: accepted, and skips a malformed finding line while keeping the rest', () => {
    const twoAttempts = `
## Orchestrator review (attempt 1)

Verdict: needs continuation
### Findings
Not a valid finding line at all
F01 — Missing validation · major · missing-requirement · cause: implementation
Evidence: apps/api/src/index.ts
Required fix: add validation.
F02 — Bad severity word · urgent · missing-test · cause: implementation

## Orchestrator review (attempt 2)

Verdict: accepted
`

    const reviews = parseOrchestratorReviews(twoAttempts)
    expect(reviews).toHaveLength(2)

    expect(reviews[0].attempt).toBe(1)
    expect(reviews[0].verdict).toBe('changes_requested')
    expect(reviews[0].findings).toEqual([
      {
        label: 'F01',
        title: 'Missing validation',
        severity: 'major',
        category: 'missing-requirement',
        cause: 'implementation',
        evidence: ['apps/api/src/index.ts'],
        requiredFix: 'add validation.',
      },
    ])
    expect(reviews[0].problems).toHaveLength(2)
    expect(reviews[0].problems[0]).toContain('Not a valid finding line')
    expect(reviews[0].problems[1]).toContain('urgent')

    expect(reviews[1]).toEqual({
      attempt: 2,
      verdict: 'accepted',
      summary: '',
      findings: [],
      corrections: [],
      problems: [],
    })
  })

  it('3. maps every verdict word according to the verdict mapping table', () => {
    const cases: Array<[string, string]> = [
      ['accepted', 'accepted'],
      ['accepted with fixes', 'accepted'],
      ['needs continuation', 'changes_requested'],
      ['changes requested', 'changes_requested'],
      ['blocked', 'blocked'],
      ['inconclusive', 'inconclusive'],
      ['pending something else', 'inconclusive'],
    ]

    for (const [word, expected] of cases) {
      expect(mapReviewVerdict(word)).toBe(expected)
      const parsed = parseOrchestratorReviews(
        `## Orchestrator review (attempt 1)\n\nVerdict: ${word}\n`
      )
      expect(parsed).toHaveLength(1)
      expect(parsed[0].verdict).toBe(expected)
    }
  })

  it('parses unknown category as maintainability with a problem, and missing cause as unknown', () => {
    const markdown = `
## Orchestrator review (attempt 1)

Verdict: changes requested
### Findings
F01 — Custom category and missing cause · minor · unknown-category
Evidence: sdk/src/index.ts
Required fix: tidy up.
`
    const reviews = parseOrchestratorReviews(markdown)
    expect(reviews).toHaveLength(1)
    expect(reviews[0].findings[0]).toMatchObject({
      label: 'F01',
      severity: 'minor',
      category: 'maintainability',
      cause: 'unknown',
      evidence: ['sdk/src/index.ts'],
      requiredFix: 'tidy up.',
    })
    expect(reviews[0].problems).toHaveLength(1)
    expect(reviews[0].problems[0]).toContain('unknown-category')
  })

  it('parses optional D20 lines under findings and corrections', () => {
    const markdown = `
## Orchestrator review (attempt 1)

Verdict: accepted with fixes
### Findings
F01 — Regressed handler · major · regression · cause: implementation
Evidence: apps/api/src/handler.ts
Required fix: restore status code.
Source execution: exec_src_1
Correction task: itask_corr_1
Corrective attempt: exec_fix_1
Revision: deadbeef1234
Expected: returns HTTP 200.
Related report: reports/01a-report.md
Verification: ver_123
### Corrections
C01 — addresses F01 · Sonnet low · status verified
Correction task: itask_corr_1
Corrective attempt: exec_fix_1
Verification: ver_123
`
    const [review] = parseOrchestratorReviews(markdown)
    expect(review.findings[0]).toEqual({
      label: 'F01',
      title: 'Regressed handler',
      severity: 'major',
      category: 'regression',
      cause: 'implementation',
      evidence: ['apps/api/src/handler.ts'],
      requiredFix: 'restore status code.',
      sourceExecution: 'exec_src_1',
      correctionTask: 'itask_corr_1',
      correctiveAttempt: 'exec_fix_1',
      revision: 'deadbeef1234',
      expected: 'returns HTTP 200.',
      relatedReport: 'reports/01a-report.md',
      verification: 'ver_123',
    })
    expect(review.corrections[0]).toEqual({
      label: 'C01',
      addresses: ['F01'],
      worker: 'Sonnet low',
      status: 'verified',
      correctionTask: 'itask_corr_1',
      correctiveAttempt: 'exec_fix_1',
      verification: 'ver_123',
    })
  })

  it('attaches reviews onto ParsedReport in parsePlanningFolder for 01d-preference-mcp-report.md', () => {
    const reportPath = path.resolve(
      __dirname,
      '../../plans/preferences-and-planning-records/reports/01d-preference-mcp-report.md'
    )
    const content = fs.readFileSync(reportPath, 'utf8')
    const parsed = parsePlanningFolder([
      { path: 'reports/01d-preference-mcp-report.md', content },
    ])
    expect(parsed.reports).toHaveLength(1)
    const report = parsed.reports[0]
    expect(report.reviews).toHaveLength(1)
    expect(report.reviews[0].attempt).toBe(1)
    expect(report.reviews[0].verdict).toBe('accepted')
    expect(report.reviews[0].findings).toHaveLength(2)
    expect(report.reviews[0].corrections).toHaveLength(2)
    expect(report.reviews[0].corrections[0].status).toBe('verified')
    expect(report.reviews[0].corrections[1].status).toBe('verified')
  })
})
