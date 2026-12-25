import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  members: vi.fn(),
  invites: vi.fn(),
  client: vi.fn(),
  people: vi.fn(),
}))

vi.mock('../../../providers/index.js', () => ({
  setProvidersForTest: vi.fn(),
  providers: { identity: { createHostWorkspaceClient: mocks.client } },
}))
vi.mock('../teams.controller.js', () => ({ projectsPeople: mocks.people }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_a' }),
}))
vi.mock('../../list-views/list-views.viewer.js', () => ({
  listViewerFrom: () => ({
    userId: 'usr_ada',
    permissions: null,
    readableProjectIds: null,
    roleKeys: [],
  }),
}))
vi.mock('../../list-views/saved-view-reader.js', () => ({
  savedViewReader: () => async () => null,
  viewerTimeZone: async () => 'UTC',
}))

const { userList } = await import('../user-list.js')

const member = (id: string, first_name: string, status = 'active') => ({
  object: 'organization_member',
  id,
  user_id: `usr_${id}`,
  role: 'member',
  role_id: null,
  position: null,
  status,
  first_name,
  last_name: null,
  email: `${first_name.toLowerCase()}@example.com`,
  avatar: null,
  created_at: 1,
})

const list = (data: unknown[]) => ({ data: { data }, error: null })

function read(
  query: Record<string, string> = {},
  { token = 'person-token', permissions = ['members.view'] } = {}
) {
  const app = express()
  app.get('/o/:organizationId/workspace-users', (req, res, next) => {
    res.locals.projectsAuth = { role: 'service' }
    res.locals.session = {
      userId: 'usr_ada',
      organizationId: 'org_1',
      permissions,
      modules: ['projects'],
    }
    void userList.list(req, res).catch(next)
  })
  const call = request(app).get('/o/org_1/workspace-users').query(query)
  call.set('authorization', 'Bearer service-key')
  return token ? call.set('x-actor-session-token', token) : call
}

const names = (body: { data: { data: { firstName: string | null }[] } }) =>
  body.data.data.map((row) => row.firstName)

beforeEach(() => {
  mocks.me.mockResolvedValue({
    data: { permissions: ['members:read', 'members:invite'] },
    error: null,
  })
  mocks.members.mockResolvedValue(
    list([member('m2', 'Grace', 'suspended'), member('m1', 'Ada')])
  )
  mocks.invites.mockResolvedValue(
    list([
      {
        id: 'inv_1',
        email: 'new@example.com',
        role: 'guest',
        status: 'pending',
        url: null,
        expires_at: 2,
        created_at: 1,
      },
    ])
  )
  mocks.people.mockResolvedValue([])
  mocks.client.mockReturnValue({
    members: { retrieveMe: mocks.me, list: mocks.members },
    invites: { list: mocks.invites },
  })
})

describe('the users list', () => {
  it('shows active members unless another view asks', async () => {
    expect(names((await read()).body)).toEqual(['Ada'])
    expect(names((await read({ view: 'system:deactivated' })).body)).toEqual([
      'Grace',
    ])
    const invited = await read({ view: 'system:invited' })
    expect(invited.body.data.data).toMatchObject([
      { kind: 'invite', email: 'new@example.com' },
    ])
  })

  it('reads Core as the person, never with the service key', async () => {
    await read()

    expect(mocks.client).toHaveBeenCalledWith('person-token', undefined)
  })

  it('refuses a service call that names no person', async () => {
    const response = await read({}, { token: '' })

    expect(response.status).toBe(403)
    expect(mocks.client).not.toHaveBeenCalled()
  })

  it('refuses a person without members.view or Core roster access', async () => {
    expect((await read({}, { permissions: [] })).status).toBe(403)

    mocks.me.mockResolvedValue({ data: { permissions: [] }, error: null })
    expect((await read()).status).toBe(403)
    expect(mocks.members).not.toHaveBeenCalled()
  })

  it('leaves invitations out for a person who may not invite', async () => {
    mocks.me.mockResolvedValue({
      data: { permissions: ['members:read'] },
      error: null,
    })

    const response = await read({ view: 'system:all' })

    expect(names(response.body)).toEqual(['Ada', 'Grace'])
    expect(mocks.invites).not.toHaveBeenCalled()
  })

  it('refuses a filter on a field it does not have', async () => {
    const filter = Buffer.from(
      JSON.stringify({
        logic: 'and',
        conditions: [{ field: 'salary', operator: 'is', value: 1 }],
      })
    ).toString('base64url')

    const response = await read({ filter })

    expect(response.status).toBe(400)
    expect(mocks.members).not.toHaveBeenCalled()
  })
})
