import { describe, expect, it, vi } from 'vitest'

vi.mock('../../issues/index.js', () => ({
  advanceForDeliverySafely: vi.fn(),
  resolveIssue: vi.fn(),
}))
vi.mock('../delivery.run-closeout.repository.js', () => ({
  lastWorkerResult: vi.fn(async () => null),
  listGoalLabels: vi.fn(async () => []),
}))
vi.mock('../delivery.status-cascade.js', () => ({
  cascadeGoalStatusForIssueSafely: vi.fn(),
}))

import { lastWorkerResult } from '../delivery.run-closeout.repository.js'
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
  it('keeps cancelled and failed work open and explains the preview without writes', async () => {
    vi.mocked(resolveIssue).mockImplementation(async (_, key) =>
      key === 'PROJ-5'
        ? null
        : ({
            id: key,
            identifier: key,
            deletedAt: null,
            completedAt: key === 'PROJ-4' ? 1n : null,
            canceledAt: null,
          } as NonNullable<Awaited<ReturnType<typeof resolveIssue>>>)
    )
    vi.mocked(lastWorkerResult).mockImplementation(async (_, id) => {
      if (id === 'PROJ-1') return { status: 'canceled' }
      if (id === 'PROJ-2') return { status: 'failed' }
      if (id === 'PROJ-6') return { status: 'running' }
      return { status: 'completed' }
    })
    const params = {
      organizationId: 'org_1',
      tenantId: 'ten_1',
      runId: 'run_1',
      prBody: 'Issues: PROJ-1, PROJ-2, PROJ-3, PROJ-4, PROJ-5, PROJ-6',
      mergeSource: 'client-gh',
    }
    const [preview] = await closeDeliveredIssues({ ...params, dryRun: true })
    expect(preview?.detail).toContain(
      'PROJ-1 stays open: its last work was cancelled.'
    )
    expect(preview?.detail).toContain(
      'PROJ-2 stays open: its last work failed.'
    )
    expect(preview?.detail).toContain(
      'PROJ-3 would close: its last work completed.'
    )
    expect(preview?.detail).toContain('PROJ-4 already closed')
    expect(preview?.detail).toContain('PROJ-5 not found')
    expect(preview?.detail).toContain(
      'PROJ-6 stays open: work on it is still running.'
    )
    expect(advanceForDeliverySafely).not.toHaveBeenCalled()

    vi.mocked(advanceForDeliverySafely).mockResolvedValue([])
    const [step] = await closeDeliveredIssues({ ...params, dryRun: false })
    expect(step?.detail).toContain(
      'PROJ-1 stays open: its last work was cancelled.'
    )
    expect(advanceForDeliverySafely).toHaveBeenCalledWith(
      'org_1',
      ['PROJ-3', 'PROJ-4'],
      'done',
      expect.anything()
    )
  })

  it('closes only the delivered phase of a partial merge, and leaves the Run Issue open', async () => {
    vi.mocked(lastWorkerResult).mockResolvedValue(null)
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
