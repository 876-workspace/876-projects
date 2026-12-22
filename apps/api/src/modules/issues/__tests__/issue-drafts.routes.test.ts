import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  discard: vi.fn(),
  scope: vi.fn(),
  template: vi.fn(),
}))
vi.mock('../issue-drafts.repository.js', () => ({
  findDraft: mocks.lookup,
  listDrafts: mocks.list,
  createDraft: mocks.create,
  updateDraft: mocks.update,
  discardDraft: mocks.discard,
}))
vi.mock('../issue-team-authorization.js', () => ({
  canBulkEditIssue: mocks.scope,
  resolveIssueTeamIdentity: async () => ({ userId: 'user_1', tenantId: 'tenant_1' }),
}))
vi.mock('../../templates/templates.repository.js', () => ({
  retrieveIssueTemplate: mocks.template,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1' }),
}))
vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  getSessionPrincipal: (res: { locals: { session?: unknown } }) =>
    res.locals.session,
}))

const { createIssueDraftsRouter } = await import('../issue-drafts.routes.js')
const { errorHandler } = await import('../../../http/error-handler.js')
const root = '/v1/organizations/org_1/issue-drafts'
const draftId = '0d854357-174c-4e3f-9160-423e2546089a'
const fields = {
  title: '',
  description: 'An incomplete idea',
  projectId: null,
  teamId: null,
  templateId: null,
  status: null,
  priority: 'none',
  assigneeUserId: null,
  dueDate: null,
}
const row = {
  id: draftId,
  updatedAt: 1710000000n,
  revision: 2,
  fields,
  publishedIssueId: null,
}

function app(userId?: string, organizationId = 'org_1') {
  const server = express()
  server.use(express.json())
  server.use((_req, res, next) => {
    if (userId)
      res.locals.session = {
        userId,
        organizationId,
        permissions: ['issues.create'],
      }
    next()
  })
  server.use(
    '/v1/organizations/:organizationId/issue-drafts',
    createIssueDraftsRouter()
  )
  return server.use(errorHandler)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.scope.mockResolvedValue(true)
  mocks.create.mockResolvedValue(row)
  mocks.lookup.mockResolvedValue(row)
  mocks.list.mockResolvedValue([row])
  mocks.update.mockResolvedValue({ ...row, revision: 3 })
  mocks.discard.mockResolvedValue({ count: 1 })
})

describe('private issue draft routes', () => {
  it('refuses service-only calls and mismatched organization sessions', async () => {
    await request(app()).get(root).expect(401)
    await request(app('user_1', 'org_other')).get(root).expect(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('allows an incomplete draft and returns to a second device as the verified author', async () => {
    await request(app('user_1')).post(root).send(fields).expect(201)
    expect(mocks.create).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', ownerUserId: 'user_1' },
      fields
    )
    const second = await request(app('user_1'))
      .get(`${root}/${draftId}`)
      .expect(200)
    expect(second.body.data.fields.description).toBe('An incomplete idea')
    const list = await request(app('user_1')).get(root).expect(200)
    expect(list.body.data.items).toEqual([
      { id: draftId, updatedAt: 1710000000, revision: 2, title: '' },
    ])
  })
  it('names only the verified owner for reads, even when a different author owns the ID', async () => {
    mocks.lookup.mockImplementation(async ({ ownerUserId }) =>
      ownerUserId === 'user_1' ? row : null
    )
    await request(app('user_2'))
      .get(`${root}/${draftId}`)
      .set('x-actor-user-id', 'user_1')
      .expect(404)
    expect(mocks.lookup).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', ownerUserId: 'user_2' },
      draftId
    )
  })
  it('cannot overwrite or discard someone’s newer version', async () => {
    await request(app('user_1'))
      .patch(`${root}/${draftId}`)
      .send({ revision: 1, fields })
      .expect(409)
    expect(mocks.update).not.toHaveBeenCalled()
    mocks.discard.mockResolvedValue({ count: 0 })
    await request(app('user_1'))
      .delete(`${root}/${draftId}?revision=1`)
      .expect(409)
    expect(mocks.discard).toHaveBeenCalledWith(
      { tenantId: 'tenant_1', ownerUserId: 'user_1' },
      draftId,
      1
    )
  })
  it('accepts only a template of this organization that fits the Team', async () => {
    const draft = { ...fields, templateId: 'tpl_1', teamId: 'team_1' }
    mocks.template.mockResolvedValue({ id: 'tpl_1', teamId: 'team_other' })
    await request(app('user_1')).post(root).send(draft).expect(403)
    mocks.template.mockResolvedValue(null)
    await request(app('user_1')).post(root).send(draft).expect(403)
    expect(mocks.create).not.toHaveBeenCalled()

    mocks.template.mockResolvedValue({ id: 'tpl_1', teamId: 'team_1' })
    await request(app('user_1')).post(root).send(draft).expect(201)
    expect(mocks.template).toHaveBeenLastCalledWith('tenant_1', 'tpl_1')
  })
  it('does not save a project/team the author cannot access', async () => {
    mocks.scope.mockResolvedValue(false)
    await request(app('user_1'))
      .post(root)
      .send({ ...fields, projectId: 'private' })
      .expect(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
