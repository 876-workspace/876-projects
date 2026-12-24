import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { goalDeletedSchema, goalDetailListSchema } from '../goal-details.js'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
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
})
