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

// Regression: PROJ-1141, a reference in the PR closed an unrelated Issue.
describe('classifyIssueKeys', () => {
  it('uses only the declared list, ignoring title, examples and prose', () => {
    const body = [
      '## Summary',
      '~~~',
      'Issues: INV-9',
      '~~~',
      '**Issues:** INV-1, INV-2, INV-1',
      'Closes INV-3. See INV-4.',
    ].join('\n')
    expect(classifyIssueKeys(body)).toEqual(['INV-1', 'INV-2'])
  })

  it.each(['Issues: none, see INV-2', 'Closes INV-2', ''])(
    'leaves mentions open for %s',
    (body) => {
      expect(classifyIssueKeys(body)).toEqual([])
    }
  )

  it.each(['to', '-', '–', 'through'])(
    'expands a range joined by %s',
    (separator) => {
      expect(
        classifyIssueKeys(`Issues: INV-834 ${separator} INV-836`)
      ).toEqual(['INV-834', 'INV-835', 'INV-836'])
    }
  )

  it('expands ranges in declaration order and removes duplicates', () => {
    expect(classifyIssueKeys('Issues: INV-737, INV-834 to INV-836')).toEqual([
      'INV-737',
      'INV-834',
      'INV-835',
      'INV-836',
    ])
    expect(
      classifyIssueKeys('Issues: INV-737, INV-834 to INV-836, INV-835')
    ).toEqual(['INV-737', 'INV-834', 'INV-835', 'INV-836'])
  })

  it('ignores text after a complete range', () => {
    expect(
      classifyIssueKeys('Issues: INV-834 to INV-836 (delivered)')
    ).toEqual(['INV-834', 'INV-835', 'INV-836'])
  })

  it.each([
    ['INV-5 to INV-3', 'INV-5'],
    ['INV-1 to CRM-3', 'INV-1'],
  ])('keeps only the first key of an invalid range %s', (range, first) => {
    expect(classifyIssueKeys(`Issues: ${range}`)).toEqual([first])
  })

  it('caps a range at 200 keys', () => {
    expect(classifyIssueKeys('Issues: INV-1 to INV-200')).toEqual(
      Array.from({ length: 200 }, (_, index) => `INV-${index + 1}`)
    )
    expect(classifyIssueKeys('Issues: INV-1 to INV-201')).toEqual(['INV-1'])
  })
})

describe('closeDeliveredIssues', () => {
  it('closes only the delivered phase of a partial merge, and leaves the Run Issue open', async () => {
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
      // PROJ-3 is named as remaining; the third phase, PROJ-4, is not named.
      prBody: 'Part of PROJ-9.\nIssues: PROJ-2\n\nRemaining: PROJ-3',
      mergeSource: 'client-gh',
      dryRun: false,
    })

    expect(advanceForDeliverySafely).toHaveBeenCalledWith(
      'org_1',
      ['iss_PROJ-2'],
      'done',
      { type: 'system', id: 'run-finalize' }
    )
  })
})
