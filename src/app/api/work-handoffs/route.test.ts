import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  list: vi.fn(),
  close: vi.fn(),
  revokeKey: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      workHandoffs: {
        list: mocks.list,
        close: mocks.close,
        revokeKey: mocks.revokeKey,
      },
    },
  },
}))
const { GET } = await import('./route.js')
const { POST: close } = await import('./[handoffId]/close/route.js')
const { POST: revoke } = await import('./[handoffId]/key/revoke/route.js')

const NOW = 1_900_000_000
beforeEach(() => {
  vi.clearAllMocks()
  vi.setSystemTime(NOW * 1000)
  mocks.auth.mockResolvedValue({ response: null, orgId: 'org_session' })
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: [{ id: 'who_1' }], has_more: false },
    error: null,
  })
  mocks.close.mockResolvedValue({ data: { id: 'who_1' }, error: null })
  mocks.revokeKey.mockResolvedValue({ data: { id: 'who_1' }, error: null })
})
const get = (query = '') =>
  GET(new Request(`http://localhost/api/work-handoffs${query}`))
const context = { params: Promise.resolve({ handoffId: 'who_1' }) }

describe('GET /api/work-handoffs', () => {
  it('reads open handoffs and those closed in the last day', async () => {
    const response = await get('?projectId=prj_1')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({
      data: { handoffs: [{ id: 'who_1' }] },
      error: null,
    })
    expect(mocks.list).toHaveBeenCalledWith(
      'org_session',
      expect.objectContaining({
        state: 'all',
        closedAfter: NOW - 86_400,
        projectId: 'prj_1',
        limit: 100,
      })
    )
  })

  it('uses the same access check as the sessions, before the service', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await get()).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
      feature: 'projects-agents',
    })
  })

  it('refuses other filters and passes on a failure', async () => {
    expect((await get('?organizationId=other')).status).toBe(422)
    expect(mocks.list).not.toHaveBeenCalled()
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/project-not-found', message: 'Not found.' },
    })
    expect((await get()).status).toBe(404)
  })
})

describe.each([
  ['close', close, mocks.close],
  ['key/revoke', revoke, mocks.revokeKey],
] as const)('POST /api/work-handoffs/:id/%s', (path, handler, call) => {
  const post = () =>
    handler(
      new Request(`http://localhost/api/work-handoffs/who_1/${path}`, {
        method: 'POST',
      }),
      context
    )

  it('needs manage access and uses the organization of the session', async () => {
    const response = await post()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      data: { id: 'who_1' },
      error: null,
    })
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.manage',
      feature: 'projects-agents',
    })
    expect(call).toHaveBeenCalledWith(
      'org_session',
      'who_1',
      expect.objectContaining({ signal: expect.anything() })
    )
  })

  it('refuses a person without it before calling the service', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await post()).status).toBe(403)
    expect(call).not.toHaveBeenCalled()
  })

  it('passes on what the service refuses', async () => {
    call.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/work-handoff-not-found',
        message: 'Handoff not found.',
      },
    })
    const response = await post()
    expect(response.status).toBe(404)
    expect((await response.json()).error.message).toBe('Handoff not found.')
    call.mockResolvedValue({
      data: null,
      error: { code: 'projects/work-handoff-closed', message: 'Closed.' },
    })
    expect((await post()).status).toBe(409)
  })
})
