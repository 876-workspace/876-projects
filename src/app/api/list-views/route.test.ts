import { beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  views: {
    list: vi.fn(),
    create: vi.fn(),
    retrieve: vi.fn(),
    update: vi.fn(),
    rows: vi.fn(),
  },
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mock.access }))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: mock.context,
  canAccess: (context: { permissions: string[] }, permission: string) =>
    context.permissions.includes(permission),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { listViews: mock.views },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: { user_2: 'Kemar' }, error: null }),
}))

import { PATCH } from './[id]/route'
import { GET, POST } from './route'
import { GET as readRows } from './rows/route'

const view = {
  id: 'view_1',
  resourceKey: 'projects.goals',
  ownerUserId: 'user_2',
  ownerName: null,
}
const get = (query: string) =>
  new Request(`http://local/api/list-views${query}`)
const send = (method: string, body: unknown) =>
  new Request('http://local/api/list-views', {
    method,
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mock.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mock.context.mockResolvedValue({
    status: 'ok',
    context: { permissions: ['projects.view'] },
  })
  mock.views.list.mockResolvedValue({ data: { data: [view] }, error: null })
  mock.views.retrieve.mockResolvedValue({ data: view, error: null })
})

it('reads views as the signed-in person and names their owners', async () => {
  const response = await GET(get('?resource=projects.goals&userId=user_9'))
  expect(mock.access).toHaveBeenCalledWith({
    module: 'goals',
    permission: 'projects.view',
  })
  expect(mock.views.list).toHaveBeenCalledWith('org_1', {
    resource: 'projects.goals',
    projectId: undefined,
    actorUserId: 'user_1',
    actorPermissions: [],
    actorRoleKeys: ['projects.view'],
  })
  expect((await response.json()).data[0].ownerName).toBe('Kemar')
})

it('refuses a list it does not know before calling the API', async () => {
  const response = await GET(get('?resource=billing.invoices'))
  expect(response.status).toBe(400)
  expect(mock.views.list).not.toHaveBeenCalled()
})

it('refuses an organization sent by the browser', async () => {
  const response = await POST(
    send('POST', {
      resource: 'projects.goals',
      name: 'Mine',
      definition: {},
      organizationId: 'org_2',
    })
  )
  expect(response.status).toBe(400)
  expect(mock.views.create).not.toHaveBeenCalled()
})

it('returns the newer view with a conflict', async () => {
  const newer = { ...view, revision: 3 }
  mock.views.update.mockResolvedValue({
    data: null,
    error: {
      code: 'projects/list-view-conflict',
      message: 'Changed',
      details: { current: newer },
    },
  })
  const response = await PATCH(
    send('PATCH', { expectedRevision: 2, name: 'New name' }),
    { params: Promise.resolve({ id: 'view_1' }) }
  )
  expect(response.status).toBe(409)
  expect((await response.json()).error.details.current).toEqual(newer)
})

it('checks the view’s own list before changing it', async () => {
  const forbidden = new Response(null, { status: 403 })
  mock.access
    .mockResolvedValueOnce({ response: null, orgId: 'org_1', userId: 'user_1' })
    .mockResolvedValueOnce({ response: forbidden })
  const response = await PATCH(
    send('PATCH', { expectedRevision: 2, name: 'New name' }),
    { params: Promise.resolve({ id: 'view_1' }) }
  )
  expect(response.status).toBe(403)
  expect(mock.views.update).not.toHaveBeenCalled()
})

it('keeps rows inside the record the list belongs to', async () => {
  mock.views.rows.mockResolvedValue({
    data: { data: [{ id: 'cyc_1' }], has_more: false },
    error: null,
  })
  const response = await readRows(
    get('/rows?resource=projects.cycles&view=system:all&team=tem_1&limit=20')
  )
  expect(mock.access).toHaveBeenCalledWith({
    module: 'cycles',
    permission: 'projects.view',
  })
  expect(mock.views.rows).toHaveBeenCalledWith(
    'org_1',
    'projects.cycles',
    expect.objectContaining({ view: 'system:all', scope: { team: 'tem_1' } }),
    {
      actorUserId: 'user_1',
      actorPermissions: [],
      actorRoleKeys: ['projects.view'],
    }
  )
  expect((await response.json()).data.data).toEqual([{ id: 'cyc_1' }])
})

it('never reads rows with a filter it cannot understand', async () => {
  const response = await readRows(
    get('/rows?resource=projects.goals&filter=broken')
  )
  expect(response.status).toBe(400)
  expect(mock.views.rows).not.toHaveBeenCalled()
})
