import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import {
  goalCommentListSchema,
  goalCommentSchema,
  goalCustomFieldListSchema,
  goalCustomFieldValueListSchema,
  goalDeletedSchema,
  goalDetailListSchema,
  goalDetailSchema,
  goalEventListSchema,
  goalSummarySchema,
  goalPlanningSchema,
  goalSectionSchema,
  goalAcceptanceCriterionSchema,
  goalDependencySchema,
} from '../goal-details.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { deletedSchema } from '../types.js'
import { createGoalsResource } from './goals.js'

import { testCredential } from '../test-credential.js'

describe('goals resource', () => {
  const resource = createGoalsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('keeps project-scoped list compatibility and supports organization goal listing', async () => {
    await resource.list('org 1', 'prj/1', { status: 'open', q: 'launch goal' })
    await resource.listAll('org 1', { status: 'completed' })

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/goals?projectId=prj%2F1&status=open&q=launch+goal',
        signal: undefined,
      },
      goalDetailListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/goals/all?status=completed',
        signal: undefined,
      },
      goalDetailListSchema
    )
  })

  it('sends goal list cursors and accepts the returned next cursor', async () => {
    await resource.list('org 1', 'prj_1', {
      limit: 25,
      after: 'ms_goal_25',
    })
    await resource.listAll('org 1', {
      projectId: 'prj_1',
      q: 'launch',
      limit: 25,
      after: 'ms_goal_25',
    })

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/goals?projectId=prj_1&limit=25&after=ms_goal_25',
        signal: undefined,
      },
      goalDetailListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/goals/all?q=launch&projectId=prj_1&limit=25&after=ms_goal_25',
        signal: undefined,
      },
      goalDetailListSchema
    )
    expect(
      goalDetailListSchema.parse({
        object: 'list',
        data: [],
        has_more: true,
        total_count: 30,
        next_cursor: 'ms_goal_50',
        url: '/goals/all',
      }).next_cursor
    ).toBe('ms_goal_50')
  })

  it('uses extended goal detail schemas for CRUD and collaboration resources', async () => {
    const input = {
      projectId: 'prj_1',
      parentGoalId: 'ms_parent',
      key: 'launch',
      name: 'Launch',
      ownerUserId: 'usr_1',
    }
    await resource.create('org 1', input)
    await resource.retrieve('org 1', 'ms/1')
    await resource.update('org 1', 'ms/1', { parentGoalId: null, status: 'completed' })
    await resource.summary.retrieve('org 1', 'ms/1')
    await resource.comments.list('org 1', 'ms/1')
    await resource.comments.create('org 1', 'ms/1', {
      body: 'Ready',
      authorUserId: 'usr_1',
    })
    await resource.events.list('org 1', 'ms/1')
    await resource.customFields.list('org 1')
    await resource.customFields.values.list('org 1', 'ms/1')
    await resource.delete('org 1', 'ms/1')

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org%201/goals',
        body: input,
      }),
      goalDetailSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: '/v1/organizations/org%201/goals/ms%2F1',
      }),
      goalDetailSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      expect.objectContaining({
        method: 'PATCH',
        body: { parentGoalId: null, status: 'completed' },
      }),
      goalDetailSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      4,
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/goals/ms%2F1/summary',
      }),
      goalSummarySchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      5,
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/goals/ms%2F1/comments',
      }),
      goalCommentListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      6,
      expect.anything(),
      expect.objectContaining({ method: 'POST' }),
      goalCommentSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      7,
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/goals/ms%2F1/events',
      }),
      goalEventListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      8,
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/goal-custom-fields',
      }),
      goalCustomFieldListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      9,
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/goals/ms%2F1/custom-field-values',
      }),
      goalCustomFieldValueListSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      10,
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/goals/ms%2F1',
        signal: undefined,
      },
      goalDeletedSchema
    )
  })

  it('forwards clearIssues and actorUserId on goal delete', async () => {
    await resource.delete('org 1', 'ms/1', {
      clearIssues: true,
      actorUserId: 'usr_1',
    })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/goals/ms%2F1?clearIssues=true&actorUserId=usr_1',
        signal: undefined,
      },
      goalDeletedSchema
    )
  })

  it('requires clearedIssueCount in goalDeletedSchema', () => {
    expect(
      goalDeletedSchema.parse({
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 0,
      })
    ).toEqual({
      object: 'projects.goal',
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 0,
    })

    expect(
      goalDeletedSchema.safeParse({
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
      }).success
    ).toBe(false)
  })

  it('preserves child Goal progress in the summary response', () => {
    const summary = {
      object: 'projects.goal-summary',
      goalId: 'ms_parent',
      parentGoalId: null,
      issueCount: 3,
      completedIssueCount: 2,
      progressPercent: 67,
      childGoals: [{
        id: 'ms_child',
        key: 'child',
        name: 'Child Goal',
        status: 'completed',
        progress: { issueCount: 2, completedIssueCount: 2, progressPercent: 100 },
      }],
    }

    expect(goalSummarySchema.parse(summary)).toEqual(summary)
  })

  it('exposes structured Goal planning records through typed resources', async () => {
    await resource.planning.retrieve('org 1', 'ms/1')
    await resource.planning.sections.create('org 1', 'ms/1', {
      key: 'goal',
      title: 'Goal',
      bodyMarkdown: 'V1 result',
    })
    await resource.planning.exitCriteria.update(
      'org 1',
      'ms/1',
      'criterion/1',
      {
        status: 'passed',
      }
    )
    await resource.planning.dependencies.create('org 1', 'ms/1', {
      predecessorGoalId: 'ms/0',
    })
    await resource.planning.sections.del('org 1', 'ms/1', 'section/1')
    await resource.planning.exitCriteria.del('org 1', 'ms/1', 'criterion/1')
    await resource.planning.dependencies.del('org 1', 'ms/1', 'dependency/1')

    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: '/v1/organizations/org%201/goals/ms%2F1/planning',
      }),
      goalPlanningSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org%201/goals/ms%2F1/sections',
      }),
      goalSectionSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      expect.objectContaining({
        method: 'PATCH',
        path: '/v1/organizations/org%201/goals/ms%2F1/exit-criteria/criterion%2F1',
      }),
      goalAcceptanceCriterionSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      4,
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        path: '/v1/organizations/org%201/goals/ms%2F1/dependencies',
      }),
      goalDependencySchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      5,
      expect.anything(),
      expect.objectContaining({
        method: 'DELETE',
        path: '/v1/organizations/org%201/goals/ms%2F1/sections/section%2F1',
      }),
      deletedSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      6,
      expect.anything(),
      expect.objectContaining({
        method: 'DELETE',
        path: '/v1/organizations/org%201/goals/ms%2F1/exit-criteria/criterion%2F1',
      }),
      deletedSchema
    )
    expect(requestMock).toHaveBeenNthCalledWith(
      7,
      expect.anything(),
      expect.objectContaining({
        method: 'DELETE',
        path: '/v1/organizations/org%201/goals/ms%2F1/dependencies/dependency%2F1',
      }),
      deletedSchema
    )
  })

  it('passes request errors through unchanged', async () => {
    const error = { code: 'projects/project-not-found', message: 'Missing.' }
    requestMock.mockResolvedValueOnce({ data: null, error })
    await expect(resource.list('org_1', 'prj_1')).resolves.toEqual({
      data: null,
      error,
    })
  })
})
