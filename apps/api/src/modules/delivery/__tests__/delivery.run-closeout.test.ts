import { describe, expect, it, vi } from 'vitest'

vi.mock('../../issues/index.js', () => ({
  advanceForDeliverySafely: vi.fn(),
  resolveIssue: vi.fn(),
}))
vi.mock('../delivery.run-closeout.repository.js', () => ({
  listGoalLabels: vi.fn(async () => []),
}))
vi.mock('../delivery.status-cascade.js', () => ({
  cascadeGoalStatusForIssueSafely: vi.fn(),
}))

import { advanceForDeliverySafely, resolveIssue } from '../../issues/index.js'
import {
  classifyIssueKeys,
  closeDeliveredIssues,
} from '../delivery.run-closeout.js'

describe('classifyIssueKeys', () => {
  it('leaves keys under a remaining line open (PR 1102 shape)', () => {
    const body = [
      '## Summary',
      '',
      'Financial foundation (INV-259), phases 4 to 8:',
      '',
      '- Fiscal year settings (INV-266).',
      '- Default deposit accounts (INV-267).',
      '- Ledger accounts per money account (INV-268).',
      '- Customer statements (INV-269).',
      '- Audit events (INV-270).',
      '',
      'Remaining before merge: phase 7c (INV-271), phase 9 and phase 10 (INV-272).',
    ].join('\n')
    const result = classifyIssueKeys('Invoice financial foundations', body)
    expect(result.delivered).toEqual([
      'INV-259',
      'INV-266',
      'INV-267',
      'INV-268',
      'INV-269',
      'INV-270',
    ])
    expect(result.notDelivered).toEqual(['INV-271', 'INV-272'])
  })

  it('includes a key named only in the title', () => {
    const result = classifyIssueKeys('INV-12 item catalog', 'No keys here.')
    expect(result.delivered).toEqual(['INV-12'])
    expect(result.notDelivered).toEqual([])
  })

  it('excludes keys under a Follow-up heading until the next heading', () => {
    const body =
      '## Done\n- INV-1\n\n## Follow-up\n- INV-2\n- INV-3\n\n## Tests\nINV-4'
    const result = classifyIssueKeys(null, body)
    expect(result.delivered).toEqual(['INV-1', 'INV-4'])
    expect(result.notDelivered).toEqual(['INV-2', 'INV-3'])
  })

  it('keeps subsections of an excluded heading excluded', () => {
    const body =
      '## Follow-up\n### API\nINV-2\n## Done\n### Next.js page\nINV-3'
    const result = classifyIssueKeys(null, body)
    expect(result.delivered).toEqual(['INV-3'])
    expect(result.notDelivered).toEqual(['INV-2'])
  })

  it('does not read Next.js or "to document" as not delivered', () => {
    const result = classifyIssueKeys(
      null,
      'Next.js route to document INV-6.\n\nTODO: INV-8'
    )
    expect(result.delivered).toEqual(['INV-6'])
    expect(result.notDelivered).toEqual(['INV-8'])
  })

  it('excludes a Related line', () => {
    const result = classifyIssueKeys(null, 'Closes INV-5\nRelated: PROJ-1')
    expect(result.delivered).toEqual(['INV-5'])
    expect(result.notDelivered).toEqual(['PROJ-1'])
  })

  it('always includes title keys', () => {
    const result = classifyIssueKeys('INV-9 item catalog', 'Deferred: INV-9')
    expect(result.delivered).toEqual(['INV-9'])
    expect(result.notDelivered).toEqual([])
  })

  it('keeps a key delivered when it is also listed as related', () => {
    const result = classifyIssueKeys(
      null,
      'Delivers INV-7.\n\n**Related** INV-7, INV-8'
    )
    expect(result.delivered).toEqual(['INV-7'])
    expect(result.notDelivered).toEqual(['INV-8'])
  })
})

describe('classifyIssueKeys references', () => {
  it.each([
    'Parent: INV-2',
    '**Parent:** INV-2',
    'Part of INV-2',
    'Depends on INV-2',
    'Refs INV-2',
    'Related INV-2',
    'See INV-2',
    'See the design in INV-2.',
    'Blocked by INV-2',
    'Part of\nINV-2',
    'Refs INV-3,\nINV-2',
    'Parent:\n\n- INV-2',
    'Depends on:\n- INV-3\n- INV-2',
    'Follow-up:\n\n- INV-3\n\n- INV-2',
    '## Parent\nINV-2',
    'Remaining: INV-2',
    '## Out of scope\n- INV-2',
  ])('leaves INV-2 open for %j', (line) => {
    const result = classifyIssueKeys(null, `Delivers INV-1.\n\n${line}`)
    expect(result.delivered).toEqual(['INV-1'])
    expect(result.notDelivered).toContain('INV-2')
  })

  it('delivers keys outside the reference on the same line', () => {
    const result = classifyIssueKeys(
      null,
      'Closes INV-1, part of INV-2\nRefs INV-3. Adds INV-4\nParent INV-5, closes INV-6'
    )
    expect(result.delivered).toEqual(['INV-1', 'INV-4', 'INV-6'])
    expect(result.notDelivered).toEqual(['INV-2', 'INV-3', 'INV-5'])
  })

  it('reads reference words in the title', () => {
    const result = classifyIssueKeys('INV-1 catalog, part of INV-2', null)
    expect(result.delivered).toEqual(['INV-1'])
    expect(result.notDelivered).toEqual(['INV-2'])
  })

  it.each([
    '```\nINV-2\n```',
    '~~~md\n```\nINV-2\n~~~',
    '- item\n\n  ```ts\n  INV-2\n  ```',
    '```\nunclosed INV-2',
    'Run `finalize INV-2` now',
    'A ``span with ` INV-2`` here',
    'Wrapped `code\nINV-2` span',
    'Link https://example.test/issues/INV-2',
    '[the issue](/issues/INV-2)',
    '> INV-2 was reported',
    '> reported\nlazily INV-2',
    'The error said "INV-2 is missing"',
    'The error said “INV-2 is missing”',
    "The error said 'INV-2 is missing'",
  ])('ignores the key in %j', (text) => {
    const result = classifyIssueKeys(null, `Delivers INV-1.\n\n${text}`)
    expect(result.delivered).toEqual(['INV-1'])
    expect(result.notDelivered).toEqual([])
  })

  it('still delivers keys around apostrophes, links and inch marks', () => {
    const result = classifyIssueKeys(
      null,
      "The user's 5\" view (INV-1) isn't broken: [INV-2](https://x.test/a)\n```\ncode\n```\nINV-3"
    )
    expect(result.delivered).toEqual(['INV-1', 'INV-2', 'INV-3'])
  })
})

describe('closeDeliveredIssues', () => {
  it('closes only the delivered phase of a partial merge, and the Run Issue', async () => {
    vi.mocked(resolveIssue).mockImplementation((async (
      _tenantId: string,
      ref: string
    ) => ({
      id: ref === 'iss_run' ? ref : `iss_${ref}`,
      identifier: ref === 'iss_run' ? 'PROJ-1' : ref,
      goalId: null,
      deletedAt: null,
    })) as unknown as typeof resolveIssue)
    vi.mocked(advanceForDeliverySafely).mockResolvedValue([])

    await closeDeliveredIssues({
      organizationId: 'org_1',
      tenantId: 'ten_1',
      runId: 'run_1',
      runIssueId: 'iss_run',
      // PROJ-3 is named as remaining; the third phase, PROJ-4, is not named.
      prTitle: 'Phase one',
      prBody: 'Part of PROJ-9.\nDelivers PROJ-2.\n\nRemaining: PROJ-3',
      mergeSource: 'client-gh',
      dryRun: false,
    })

    expect(advanceForDeliverySafely).toHaveBeenCalledWith(
      'org_1',
      ['iss_run', 'iss_PROJ-2'],
      'done',
      { type: 'system', id: 'run-finalize' }
    )
  })
})
