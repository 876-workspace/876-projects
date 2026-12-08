import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMocks = vi.hoisted(() => ({
  issueFindFirst: vi.fn(),
  goalFindFirst: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    issue: {
      findFirst: prismaMocks.issueFindFirst,
    },
    goal: {
      findFirst: prismaMocks.goalFindFirst,
    },
  },
}))

import { collectSessionCloseoutWarnings } from './agent-session.service.js'
import { revertAbandonedIssue } from '../issues/issues.service.js'
import type { IssueTransaction } from '../issues/index.js'

describe('collectSessionCloseoutWarnings', () => {
  beforeEach(() => {
    prismaMocks.issueFindFirst.mockReset()
    prismaMocks.goalFindFirst.mockReset()
  })

  it('warns when an Issue is still in-progress after session ends', async () => {
    prismaMocks.issueFindFirst.mockResolvedValue({
      id: 'iss_1',
      identifier: 'PROJ-724',
      status: 'in-progress',
      goalId: null,
      workflowState: { key: 'in-progress', category: 'started' },
    })

    const warnings = await collectSessionCloseoutWarnings('ten_1', 'iss_1')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({
      code: 'CLOSEOUT_ISSUE_STILL_IN_PROGRESS',
      required: false,
    })
    expect(warnings[0]!.message).toContain('PROJ-724')
  })

  it('does not warn when the Issue is already in-review or done', async () => {
    prismaMocks.issueFindFirst.mockResolvedValue({
      id: 'iss_1',
      identifier: 'PROJ-724',
      status: 'in-review',
      goalId: null,
      workflowState: { key: 'in-review', category: 'started' },
    })
    expect(await collectSessionCloseoutWarnings('ten_1', 'iss_1')).toEqual([])

    prismaMocks.issueFindFirst.mockResolvedValue({
      id: 'iss_1',
      identifier: 'PROJ-724',
      status: 'done',
      goalId: null,
      workflowState: { key: 'done', category: 'completed' },
    })
    expect(await collectSessionCloseoutWarnings('ten_1', 'iss_1')).toEqual([])
  })

  it('warns when an open Goal has zero remaining open Issues', async () => {
    prismaMocks.issueFindFirst.mockResolvedValue({
      id: 'iss_1',
      identifier: 'PROJ-724',
      status: 'done',
      goalId: 'goal_1',
      workflowState: { key: 'done', category: 'completed' },
    })
    prismaMocks.goalFindFirst.mockResolvedValue({
      id: 'goal_1',
      name: 'Reliable close-out',
      issues: [
        { workflowState: { category: 'completed' } },
        { workflowState: { category: 'canceled' } },
      ],
    })

    const warnings = await collectSessionCloseoutWarnings('ten_1', 'iss_1')
    expect(warnings).toEqual([
      expect.objectContaining({
        code: 'CLOSEOUT_GOAL_READY_TO_COMPLETE',
        required: false,
        message: 'Goal "Reliable close-out" has no open Issues remaining; mark it completed.',
      }),
    ])
  })
})

describe('revertAbandonedIssue', () => {
  const actor = { type: 'system' as const, id: 'session-ended' }

  function makeTx(overrides: {
    issue?: unknown
    activeExecution?: unknown
    activePr?: unknown
    completedReport?: unknown
    todoState?: unknown
  }) {
    const client = {
      issue: {
        findFirst: vi.fn().mockResolvedValue(
          overrides.issue ?? {
            id: 'iss_1',
            tenantId: 'ten_1',
            teamId: 'team_1',
            status: 'in-progress',
            workflowState: { key: 'in-progress', category: 'started' },
          }
        ),
      },
      execution: {
        findFirst: vi.fn().mockResolvedValue(overrides.activeExecution ?? null),
      },
      workItemDevelopmentLink: {
        findFirst: vi.fn().mockResolvedValue(overrides.activePr ?? null),
      },
      executionReport: {
        findFirst: vi.fn().mockResolvedValue(overrides.completedReport ?? null),
      },
      workflowState: {
        findFirst: vi.fn().mockResolvedValue(overrides.todoState ?? { key: 'todo' }),
      },
    }
    return {
      transactionClient: client,
    } as unknown as IssueTransaction
  }

  it('skips when the Issue is already in-review or done', async () => {
    const tx = makeTx({
      issue: {
        id: 'iss_1',
        tenantId: 'ten_1',
        teamId: 'team_1',
        status: 'in-review',
        workflowState: { key: 'in-review', category: 'started' },
      },
    })
    expect(await revertAbandonedIssue('org_1', 'iss_1', tx, actor)).toEqual({
      reverted: false,
      reason: 'not-in-progress',
    })
  })

  it('skips when another execution is still active on the Issue', async () => {
    const tx = makeTx({ activeExecution: { id: 'agex_other' } })
    expect(await revertAbandonedIssue('org_1', 'iss_1', tx, actor)).toEqual({
      reverted: false,
      reason: 'active-execution',
    })
  })

  it('skips when an open or merged pull request exists for the Issue', async () => {
    const tx = makeTx({ activePr: { id: 'devl_pr_1' } })
    expect(await revertAbandonedIssue('org_1', 'iss_1', tx, actor)).toEqual({
      reverted: false,
      reason: 'open-pr',
    })
  })

  it('skips when a completed final report already exists for the Issue', async () => {
    const tx = makeTx({ completedReport: { id: 'agexrpt_1' } })
    expect(await revertAbandonedIssue('org_1', 'iss_1', tx, actor)).toEqual({
      reverted: false,
      reason: 'completed-report',
    })
  })
})
