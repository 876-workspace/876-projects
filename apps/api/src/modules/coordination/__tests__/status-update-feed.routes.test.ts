import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  actor: vi.fn(), list: vi.fn(), retrieve: vi.fn(), following: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getSessionPrincipal: (res: { locals: { session?: unknown } }) => res.locals.session,
}))
vi.mock('../../software/project-access.js', () => ({ resolveProjectActor: mocks.actor }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: async () => ({ id: 'tenant_1' }) }))
vi.mock('../status-update-feed.service.js', () => ({
  listStatusUpdateFeed: mocks.list, readFeedUpdate: mocks.retrieve, setUpdateFollowing: mocks.following,
}))
const { createStatusUpdateFeedRouter } = await import('../status-update-feed.routes.js')
const { errorHandler } = await import('../../../http/error-handler.js')

function app(session?: { userId: string; organizationId: string; permissions: string[] }) {
  const server = express()
  server.use(express.json())
  server.use((_req, res, next) => {
    res.locals.session = session
    next()
  })
  server.use('/v1/organizations/:organizationId/status-update-feed', createStatusUpdateFeedRouter())
  return server.use(errorHandler)
}

const root = '/v1/organizations/org_1/status-update-feed'
const person = { userId: 'user_1', organizationId: 'org_1', permissions: ['projects.view'] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.actor.mockResolvedValue({ userId: 'user_1', kind: 'person' })
  mocks.list.mockResolvedValue({ data: { items: [], next: null }, error: null })
})

describe('project update feed API access', () => {
  it('requires a verified person in the requested workspace with Projects view permission', async () => {
    await request(app()).get(root).set('x-actor-user-id', 'user_1').expect(403)
    await request(app({ ...person, organizationId: 'org_other' })).get(root).expect(403)
    await request(app({ ...person, permissions: [] })).get(root).expect(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('uses the server-resolved actor and prevents caching', async () => {
    await request(app(person)).get(root + '?mode=following').expect(200).expect('Cache-Control', 'private, no-store')
    expect(mocks.list).toHaveBeenCalledWith({ tenantId: 'tenant_1', actor: { userId: 'user_1', kind: 'person' } },
      expect.objectContaining({ mode: 'following', limit: 20 }))
    mocks.actor.mockResolvedValueOnce({ userId: 'user_1', kind: 'person', denied: true })
    await request(app(person)).get(root + '/upd_secret').expect(403)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
