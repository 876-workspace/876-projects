import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  queryMetrics: vi.fn(),
  listDefinitions: vi.fn(),
  requestModules: vi.fn(),
  getSessionPrincipal: vi.fn(),
  getRequestProjectAccessScope: vi.fn(),
  canReadSharedScope: vi.fn(),
  readableTeamIdsFor: vi.fn(),
}))

vi.mock('./statistics.service.js', () => ({
  queryMetrics: mocks.queryMetrics,
  listDefinitions: mocks.listDefinitions,
}))
vi.mock('../../http/module-access.js', () => ({
  requestModules: mocks.requestModules,
}))
vi.mock('../../http/session-auth.js', () => ({
  getSessionPrincipal: mocks.getSessionPrincipal,
}))
vi.mock('../software/project-access.js', () => ({
  actorFromRequest: () => ({ kind: 'person' }),
  getRequestProjectAccessScope: mocks.getRequestProjectAccessScope,
  canReadSharedScope: mocks.canReadSharedScope,
  readableTeamIdsFor: mocks.readableTeamIdsFor,
}))

import { errorHandler } from '../../http/error-handler.js'
import * as controller from './statistics.controller.js'

const app = express()
app.use(express.json())
app.post('/v1/organizations/:organizationId/metrics/query', controller.query)
app.use(errorHandler)

const post = (body: unknown) =>
  request(app)
    .post('/v1/organizations/org_1/metrics/query')
    .send(body as object)
const metrics = [{ key: 'issues-open' }]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requestModules.mockResolvedValue(['issues'])
  mocks.getSessionPrincipal.mockReturnValue(null)
  mocks.getRequestProjectAccessScope.mockReturnValue(null)
  mocks.queryMetrics.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

describe('metric query controller', () => {
  it('refuses another person’s user scope from a session', async () => {
    mocks.getSessionPrincipal.mockReturnValue({
      userId: 'user_1',
      modules: ['issues'],
      permissions: ['issues.view'],
    })

    const response = await post({
      scope: { type: 'user', id: 'user_2' },
      metrics,
    })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/forbidden')
    expect(mocks.queryMetrics).not.toHaveBeenCalled()
  })

  it('passes the session modules and permissions to the service', async () => {
    mocks.getSessionPrincipal.mockReturnValue({
      userId: 'user_1',
      modules: ['issues'],
      permissions: ['issues.view'],
    })

    const response = await post({
      scope: { type: 'user', id: 'user_1' },
      metrics,
    })

    expect(response.status).toBe(200)
    expect(mocks.queryMetrics).toHaveBeenCalledWith(
      'org_1',
      { scope: { type: 'user', id: 'user_1' }, metrics },
      ['issues'],
      { readable: null, permissions: ['issues.view'] }
    )
    expect(mocks.requestModules).not.toHaveBeenCalled()
  })

  it('limits a restricted caller to what they may read', async () => {
    mocks.getRequestProjectAccessScope.mockReturnValue({
      unrestricted: false,
      readableIds: new Set(['prj_1']),
    })
    mocks.canReadSharedScope.mockReturnValue(false)
    mocks.readableTeamIdsFor.mockResolvedValue(['team_1'])

    await post({ scope: { type: 'organization' }, metrics })

    expect(mocks.queryMetrics.mock.calls[0]![3]).toEqual({
      readable: {
        projectIds: ['prj_1'],
        allowShared: false,
        teamIds: ['team_1'],
      },
      permissions: null,
    })
  })

  it('fails the whole batch only when the body is invalid', async () => {
    const response = await post({
      scope: { type: 'organization' },
      metrics: Array.from({ length: 13 }, () => ({ key: 'issues-open' })),
    })

    expect(response.status).toBe(400)
    expect(mocks.queryMetrics).not.toHaveBeenCalled()
  })
})
