import { homeRecentWorkSchema } from '@876/projects/contracts'
import { UNPLANNED_ACTOR_ID } from '../delivery/delivery.lifecycle.js'
import { describe, expect, it } from 'vitest'
import {
  buildRecentWork,
  type FinishedWork,
  type RecentWorkCatalog,
  type RecentWorkPerson,
} from './home-dashboard.recent-work.js'

const catalog: RecentWorkCatalog = {
  harnesses: [
    { key: 'codex-cli', name: 'Codex' },
    { key: 'antigravity', name: 'Antigravity' },
  ],
  models: [
    { key: 'gpt-6-sol', name: 'GPT-6 Sol', aliases: [] },
    { key: 'gemini-4-neon', name: 'Gemini 4 Neon', aliases: ['agy-neon'] },
  ],
}

const people = new Map<string, RecentWorkPerson>([
  [
    'user_creator',
    {
      userId: 'user_creator',
      name: 'Ada Lovelace',
      avatar: 'https://cdn.example/ada.png',
    },
  ],
  [
    'user_assignee',
    {
      userId: 'user_assignee',
      name: 'Grace Hopper',
      avatar: null,
    },
  ],
])

function work(overrides: Partial<FinishedWork> & { id: string }): FinishedWork {
  return {
    briefId: null,
    status: 'completed',
    terminationReason: null,
    sessionTitle: null,
    harnessKey: 'codex-cli',
    modelKey: 'gpt-6-sol',
    canonicalModelKey: null,
    rawModelIdentifier: null,
    startedAt: 100,
    finishedAt: 500,
    updatedAt: 500,
    brief: { title: 'Document Core contracts' },
    assignedIssue: null,
    run: {
      createdByUserId: 'user_creator',
      issue: {
        identifier: 'CORE-11',
        summary: 'Documents Core contracts so callers have typed clients.',
        assigneeUserId: 'user_assignee',
      },
      project: { key: 'CORE' },
    },
    reports: [
      {
        id: 'rpt_default',
        kind: 'implementation',
        status: 'final',
        result: 'completed',
        title: 'Default report',
        summary: 'Completed the brief.',
        submittedAt: 490,
      },
    ],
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
  it('shows completed executions with a final report, harness, model and person', () => {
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
      5,
      { catalog, people }
    )
    expect(result).toEqual({
      items: [
        {
          executionId: 'agex_4',
          reportId: 'rpt_4',
          issueIdentifier: 'CORE-11',
          issueSummary:
            'Documents Core contracts so callers have typed clients.',
          projectKey: 'CORE',
          title: 'Document Core contracts',
          harness: { key: 'codex-cli', name: 'Codex' },
          model: { key: 'gpt-6-sol', name: 'GPT-6 Sol' },
          person: {
            userId: 'user_creator',
            name: 'Ada Lovelace',
            avatar: 'https://cdn.example/ada.png',
          },
          ownReport: true,
          changedPaths: ['sdk/src/audit.ts'],
          changedPathCount: 1,
          finishedAt: 500,
        },
      ],
    })
  })

  it('omits partial, failed, cancelled, killed and OOM executions', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_partial_status',
          status: 'completed',
          reports: [
            {
              id: 'rpt_p1',
              kind: 'implementation',
              status: 'partial',
              result: null,
              title: 'Partial',
              summary: 'Stopped midway.',
              submittedAt: 480,
            },
          ],
        }),
        work({
          id: 'agex_partial_result',
          status: 'completed',
          reports: [
            {
              id: 'rpt_p2',
              kind: 'implementation',
              status: 'final',
              result: 'partial',
              title: 'Partial',
              summary: 'Partial work.',
              submittedAt: 480,
            },
          ],
        }),
        work({
          id: 'agex_failed',
          status: 'failed',
          reports: [recovery('rpt_f1', 'failed')],
        }),
        work({
          id: 'agex_cancelled_after',
          status: 'canceled',
          startedAt: 100,
          reports: [recovery('rpt_c1', 'failed')],
        }),
        work({
          id: 'agex_killed',
          status: 'killed',
          reports: [],
        }),
        work({
          id: 'agex_oom',
          status: 'failed',
          terminationReason: 'oom',
          reports: [
            {
              id: 'rpt_oom_own',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Done before OOM',
              summary: 'Done.',
              submittedAt: 480,
            },
          ],
        }),
      ],
      5,
      { catalog, people }
    )
    expect(result).toEqual({ items: [] })
  })

  it('omits executions cancelled before start with no count', () => {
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
      5,
      { catalog, people }
    )
    expect(result).toEqual({ items: [] })
    expect('cancelledBeforeStart' in result).toBe(false)
  })

  it('keeps only the newest 5 completed items and deduplicates by Brief', () => {
    const rows = [
      work({
        id: 'agex_failed_newer',
        briefId: 'b1',
        status: 'failed',
        reports: [],
      }),
      work({ id: 'agex_1', briefId: 'b1', finishedAt: 600 }),
      work({ id: 'agex_1_older', briefId: 'b1', finishedAt: 550 }),
      work({ id: 'agex_2', briefId: 'b2', finishedAt: 500 }),
      work({ id: 'agex_3', briefId: 'b3', finishedAt: 400 }),
      work({ id: 'agex_4', briefId: 'b4', finishedAt: 300 }),
      work({ id: 'agex_5', briefId: 'b5', finishedAt: 200 }),
      work({ id: 'agex_6', briefId: 'b6', finishedAt: 100 }),
    ]
    const result = buildRecentWork(rows, 5, { catalog, people })
    expect(result.items.map((item) => item.executionId)).toEqual([
      'agex_1',
      'agex_2',
      'agex_3',
      'agex_4',
      'agex_5',
    ])
  })

  it('falls back to the Issue assignee when the Run has no creator, or null when none', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_issue_assignee',
          run: {
            createdByUserId: null,
            issue: { identifier: 'CORE-12', assigneeUserId: 'user_assignee' },
            project: { key: 'CORE' },
          },
        }),
        work({
          id: 'agex_no_person',
          run: {
            createdByUserId: null,
            issue: { identifier: 'CORE-13', assigneeUserId: null },
            project: { key: 'CORE' },
          },
        }),
      ],
      5,
      { catalog, people }
    )
    expect(result.items[0]?.person).toEqual({
      userId: 'user_assignee',
      name: 'Grace Hopper',
      avatar: null,
    })
    expect(result.items[1]?.person).toBeNull()
  })

  it('strips effort suffixes and omits unresolved harness, model or person instead of showing ids', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_effort',
          harnessKey: 'antigravity',
          modelKey: 'gemini-4-neon-xhigh',
          run: {
            createdByUserId: 'user_missing',
            issue: { identifier: 'CORE-14', assigneeUserId: null },
            project: { key: 'CORE' },
          },
        }),
        work({
          id: 'agex_unknown',
          harnessKey: 'custom-unlisted-harness-id',
          modelKey: 'mdl_unknown_99',
          run: {
            createdByUserId: 'user_missing',
            issue: { identifier: 'CORE-15', assigneeUserId: null },
            project: { key: 'CORE' },
          },
        }),
      ],
      5,
      { catalog, people }
    )
    expect(result.items[0]).toMatchObject({
      harness: { key: 'antigravity', name: 'Antigravity' },
      model: { key: 'gemini-4-neon', name: 'Gemini 4 Neon' },
      person: null,
    })
    expect(result.items[1]).toMatchObject({
      harness: null,
      model: null,
      person: null,
    })
  })

  it('uses the Issue summary for the matched Issue instead of the report summary, with no fallback to report text', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_assigned_summary',
          assignedIssue: {
            identifier: 'CORE-21',
            summary: '  Assigned Issue summary text.  ',
            assigneeUserId: null,
          },
          run: {
            createdByUserId: 'user_creator',
            issue: {
              identifier: 'CORE-11',
              summary: 'Run Issue summary should not win.',
              assigneeUserId: null,
            },
            project: { key: 'CORE' },
          },
          reports: [
            {
              id: 'rpt_21',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Report title',
              summary: 'Report summary must not appear.',
              submittedAt: 490,
            },
          ],
        }),
        work({
          id: 'agex_assigned_null_summary',
          assignedIssue: {
            identifier: 'CORE-22',
            summary: null,
            assigneeUserId: null,
          },
          run: {
            createdByUserId: 'user_creator',
            issue: {
              identifier: 'CORE-11',
              summary: 'Run Issue summary must not leak to assigned Issue.',
              assigneeUserId: null,
            },
            project: { key: 'CORE' },
          },
          reports: [
            {
              id: 'rpt_22',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Report title',
              summary: 'Report summary must not be a fallback.',
              submittedAt: 490,
            },
          ],
        }),
        work({
          id: 'agex_run_null_summary',
          assignedIssue: null,
          run: {
            createdByUserId: 'user_creator',
            issue: {
              identifier: 'CORE-23',
              summary: '   ',
              assigneeUserId: null,
            },
            project: { key: 'CORE' },
          },
          reports: [
            {
              id: 'rpt_23',
              kind: 'implementation',
              status: 'final',
              result: 'completed',
              title: 'Report title',
              summary: 'Report summary still must not be used.',
              submittedAt: 490,
            },
          ],
        }),
      ],
      5,
      { catalog, people }
    )

    expect(result.items[0]).toMatchObject({
      issueIdentifier: 'CORE-21',
      issueSummary: 'Assigned Issue summary text.',
    })
    expect('summary' in result.items[0]!).toBe(false)
    expect(result.items[1]).toMatchObject({
      issueIdentifier: 'CORE-22',
      issueSummary: null,
    })
    expect(result.items[2]).toMatchObject({
      issueIdentifier: 'CORE-23',
      issueSummary: null,
    })
  })

  it('inherits person attribution from parent run creator, claim owner, or approver when the run creator is null', () => {
    const result = buildRecentWork(
      [
        work({
          id: 'agex_parent_creator',
          parent: { run: { createdByUserId: 'user_creator' } },
          run: {
            createdByUserId: null,
            issue: {
              identifier: 'PROJ-699',
              summary: null,
              assigneeUserId: null,
            },
            project: { key: 'PROJ' },
          },
        }),
        work({
          id: 'agex_claim_owner',
          parent: null,
          issueClaims: [{ ownerUserId: 'user_creator' }],
          run: {
            createdByUserId: null,
            issue: {
              identifier: 'PROJ-702',
              summary: null,
              assigneeUserId: null,
            },
            project: { key: 'PROJ' },
          },
        }),
        work({
          id: 'agex_accepted_by',
          parent: null,
          issueClaims: [],
          acceptedByUserId: 'user_assignee',
          run: {
            createdByUserId: null,
            issue: {
              identifier: 'PROJ-703',
              summary: null,
              assigneeUserId: null,
            },
            project: { key: 'PROJ' },
          },
        }),
      ],
      5,
      { catalog, people }
    )

    expect(result.items.map((item) => item.person?.userId)).toEqual([
      'user_creator',
      'user_creator',
      'user_assignee',
    ])
  })
})

it('does not attribute a standing session to its storage bucket', () => {
  const base = work({
    id: 'agex_loose',
    changedPaths: ['src/one.ts', 'src/two.ts'],
  })
  const bucket = {
    ...base.run.issue,
    summary: 'Synthetic bucket summary',
    creatorActorId: UNPLANNED_ACTOR_ID,
  }
  const { items } = buildRecentWork(
    [
      { ...base, run: { ...base.run, issue: bucket } },
      {
        ...base,
        id: 'agex_assigned',
        assignedIssue: base.run.issue,
        run: { ...base.run, issue: bucket },
      },
      { ...base, id: 'agex_tracked', assignedIssue: bucket },
    ],
    5
  )
  expect(items[0]).toMatchObject({
    issueIdentifier: null,
    issueSummary: null,
    reportId: 'rpt_default',
    changedPaths: ['src/one.ts', 'src/two.ts'],
  })
  expect(homeRecentWorkSchema.parse(items[0]).issueIdentifier).toBeNull()
  expect(items[1]).toMatchObject({
    issueIdentifier: 'CORE-11',
    issueSummary: base.run.issue.summary,
  })
  expect(items[2]).toMatchObject({
    issueIdentifier: 'CORE-11',
    issueSummary: base.run.issue.summary,
  })
})
