import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  suggestNextIssues: vi.fn(),
  getSessionPrincipal: vi.fn(),
  getRequestProjectAccessScope: vi.fn(),
  actorFromRequest: vi.fn(),
  canReadSharedScope: vi.fn(),
  readableTeamIdsFor: vi.fn(),
}))

vi.mock('./suggestions.service.js', () => ({
  suggestNextIssues: mocks.suggestNextIssues,
}))
vi.mock('../../http/session-auth.js', () => ({
  getSessionPrincipal: mocks.getSessionPrincipal,
}))
vi.mock('../software/project-access.js', () => ({
  actorFromRequest: mocks.actorFromRequest,
  getRequestProjectAccessScope: mocks.getRequestProjectAccessScope,
  canReadSharedScope: mocks.canReadSharedScope,
  readableTeamIdsFor: mocks.readableTeamIdsFor,
}))

import { errorHandler } from '../../http/error-handler.js'
import * as controller from './suggestions.controller.js'

const app = express()
app.get(
  '/v1/organizations/:organizationId/suggestions/next-issues',
  controller.nextIssues
)
app.use(errorHandler)

const get = (query: string) =>
  request(app).get(`/v1/organizations/org_1/suggestions/next-issues?${query}`)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSessionPrincipal.mockReturnValue(null)
  mocks.getRequestProjectAccessScope.mockReturnValue(null)
  mocks.actorFromRequest.mockReturnValue({ userId: null })
  mocks.suggestNextIssues.mockResolvedValue({
    data: {
      object: 'projects.next-issue-suggestions',
      data: [],
      cycles: [],
    },
    error: null,
  })
})

describe('next Issues controller', () => {
  it('defaults the limit', async () => {
    const response = await get('scope=goal&id=goal_1')

    expect(response.status).toBe(200)
    expect(mocks.suggestNextIssues).toHaveBeenCalledWith('org_1', {
      scope: { type: 'goal', id: 'goal_1' },
      limit: 5,
      access: null,
      membershipId: null,
    })
  })

  it.each([
    'scope=organization&id=x',
    'scope=project',
    'scope=project&id=p&limit=0',
    'scope=project&id=p&limit=21',
  ])('refuses %s', async (query) => {
    const response = await get(query)

    expect(response.status).toBe(400)
    expect(mocks.suggestNextIssues).not.toHaveBeenCalled()
  })

  it.each([
    ['another person', 'scope=user&id=user_2', ['issues.view']],
    ['no Issue access', 'scope=project&id=prj_1', ['projects.view']],
  ])('refuses a session with %s', async (_name, query, permissions) => {
    mocks.getSessionPrincipal.mockReturnValue({
      userId: 'user_1',
      permissions,
    })

    const response = await get(query)

    expect(response.status).toBe(403)
    expect(mocks.suggestNextIssues).not.toHaveBeenCalled()
  })

  it('passes the restricted access and the asked user’s own membership', async () => {
    mocks.getRequestProjectAccessScope.mockReturnValue({
      unrestricted: false,
      readableIds: new Set(['prj_1']),
    })
    mocks.actorFromRequest.mockReturnValue({
      userId: 'user_1',
      membershipId: 'mem_1',
    })
    mocks.canReadSharedScope.mockReturnValue(false)
    mocks.readableTeamIdsFor.mockResolvedValue(['team_1'])

    await get('scope=user&id=user_1&limit=3')
    await get('scope=user&id=user_2')

    expect(mocks.suggestNextIssues.mock.calls[0]![1]).toEqual({
      scope: { type: 'user', id: 'user_1' },
      limit: 3,
      access: {
        projectIds: ['prj_1'],
        allowShared: false,
        teamIds: ['team_1'],
      },
      membershipId: 'mem_1',
    })
    expect(mocks.suggestNextIssues.mock.calls[1]![1].membershipId).toBeNull()
  })
})
