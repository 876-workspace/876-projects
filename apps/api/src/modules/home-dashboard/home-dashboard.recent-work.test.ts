import { describe, expect, it } from 'vitest'
import {
  buildRecentWork,
  type FinishedWork,
} from './home-dashboard.recent-work.js'

function work(overrides: Partial<FinishedWork> & { id: string }): FinishedWork {
  return {
    briefId: null,
    status: 'completed',
    terminationReason: null,
    sessionTitle: null,
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6-sol',
    startedAt: 100,
    finishedAt: 500,
    updatedAt: 500,
    brief: { title: 'Document Core contracts' },
    assignedIssue: null,
    run: { issue: { identifier: 'CORE-11' }, project: { key: 'CORE' } },
    reports: [],
    changedPaths: [],
    ...overrides,
  }
}

const recovery = (id: string, result: string | null = 'failed') => ({
  id,
  kind: 'recovery',
  status: result ? 'final' : 'partial',
  result,
  title: 'Recovery report (synthetic): cancelled',
  summary: '876 wrote this report because the worker ended without one.',
  submittedAt: 500,
})

describe('buildRecentWork', () => {
  it('counts workers cancelled before they started instead of listing them', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_1',
          status: 'canceled',
          startedAt: null,
          reports: [recovery('rpt_1')],
        }),
        work({
          id: 'agex_2',
          status: 'canceled',
          startedAt: null,
          reports: [recovery('rpt_2')],
        }),
      ],
      6
    )
    expect(result).toEqual({ items: [], cancelledBeforeStart: 2 })
  })

  it('never labels a cancel after start as failed', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_1',
          status: 'canceled',
          reports: [recovery('rpt_1', 'failed')],
        }),
      ],
      6
    )
    expect(result.items[0]).toMatchObject({ outcome: 'cancelled' })
    expect(result.cancelledBeforeStart).toBe(0)
  })

  it('shows the worker own report and real changed paths for a memory kill', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_3',
          briefId: 'impbrf_2',
          status: 'failed',
          terminationReason: 'oom',
          brief: { title: 'Document Core, Account and Platform SDK contracts' },
          reports: [
            recovery('rpt_synth', null),
            {
              id: 'rpt_own',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Core and Account contracts documented',
              summary: 'Documented two packages.',
              submittedAt: 400,
            },
          ],
          changedPaths: [
            'packages/account/src/a.ts',
            'packages/account/src/b.ts',
          ],
        }),
      ],
      6
    )
    expect(result.items).toEqual([
      expect.objectContaining({
        reportId: 'rpt_own',
        ownReport: true,
        outcome: 'killed',
        outcomeDetail: 'memory',
        title: 'Document Core, Account and Platform SDK contracts',
        issueIdentifier: 'CORE-11',
        worker: 'codex-cli · gpt-6-sol',
        changedPathCount: 2,
        changedPaths: [
          'packages/account/src/a.ts',
          'packages/account/src/b.ts',
        ],
      }),
    ])
  })

  it('reports a normal completion with its own report', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_4',
          reports: [
            {
              id: 'rpt_4',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Audit built',
              summary: 'Built the audit.',
              submittedAt: 480,
            },
          ],
          changedPaths: ['sdk/src/audit.ts'],
        }),
      ],
      6
    )
    expect(result.items[0]).toMatchObject({
      outcome: 'completed',
      ownReport: true,
      summary: 'Built the audit.',
      finishedAt: 500,
    })
  })

  it('keeps only the latest attempt per Brief and caps the list', () => {
    const rows = [
      work({ id: 'agex_new', briefId: 'b1', status: 'completed' }),
      work({ id: 'agex_old', briefId: 'b1', status: 'failed' }),
      work({ id: 'agex_a', briefId: 'b2' }),
      work({ id: 'agex_b', briefId: 'b3' }),
    ]
    const result = buildRecentWork(rows, 2)
    expect(result.items.map((item) => item.executionId)).toEqual([
      'agex_new',
      'agex_a',
    ])
  })

  it('falls back to a recovery report as partial when the worker changed files', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_5',
          status: 'failed',
          reports: [recovery('rpt_5', null)],
          changedPaths: ['a.ts'],
        }),
      ],
      6
    )
    expect(result.items[0]).toMatchObject({
      outcome: 'partial',
      ownReport: false,
      reportId: 'rpt_5',
    })
  })
})
