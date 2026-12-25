import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * The requests a signed-in page and an API route make before their own work,
 * recorded at `fetch` so no client in between is assumed.
 */

const state = vi.hoisted(() => ({
  /** Next's per-request store: one object for each request. */
  request: {} as object,
  cookies: {} as Record<string, string>,
  local: false,
  /** Refusals by person token, and changes to the access answer. */
  starts: {} as Record<string, unknown>,
  change: {} as Record<string, unknown>,
  log: [] as string[],
}))

vi.mock('next/dist/server/app-render/work-async-storage.external', () => ({
  workAsyncStorage: { getStore: () => state.request },
}))
vi.mock('next/server', () => ({ after: () => {} }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      state.cookies[name] ? { name, value: state.cookies[name] } : undefined,
    getAll: () =>
      Object.entries(state.cookies).map(([name, value]) => ({ name, value })),
  }),
  headers: async () => new Headers(),
}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/lib/configuration', () => ({
  isLocalIdentity: () => state.local,
  projectsApiUrl: () => 'http://projects.test',
}))
vi.mock('@/lib/clients/credential', () => ({
  getServiceCredential: () => ({
    headersFor: async () => ({ data: {}, error: null }),
  }),
}))

const person = (id: string, organizationId: string) => ({
  user: {
    id,
    email: `${id}@example.org`,
    orgId: organizationId,
    firstName: null,
    lastName: null,
    avatar: null,
  },
  accessToken: `token-${id}`,
})

const membershipRow = (
  id: string,
  organizationId: string,
  overrides: Record<string, unknown> = {}
) => ({
  id,
  role: 'admin',
  status: 'active',
  permissions: [],
  organization: {
    id: organizationId,
    name: organizationId,
    slug: organizationId,
    status: 'active',
    logo_url: null,
  },
  ...overrides,
})

function accessStart(userId: string, organizationId: string) {
  return {
    user: { id: userId, status: 'active' },
    memberships: [membershipRow(`mem_${userId}`, organizationId)],
    organizationId,
    subscription: {
      object: 'subscription',
      id: 'sub_1',
      organization_id: organizationId,
      app_id: 'app_projects',
      app_slug: '876-projects',
      app_name: 'Projects',
      status: 'active',
      items: [],
      created_at: 1,
      updated_at: 1,
    },
    membership: {
      object: 'app_membership',
      id: `apm_${userId}`,
      organization_id: organizationId,
      user_id: userId,
      membership_id: `mem_${userId}`,
      app_id: 'app_projects',
      app_slug: '876-projects',
      app_name: 'Projects',
      status: 'active',
      assigned: true,
      entitled: true,
      app_role: null,
      permission_grants: [],
      permission_denies: [],
      effective_permissions: ['projects.view'],
      title: null,
      attributes: null,
      assigned_by: null,
      assigned_at: null,
      last_access_at: null,
      revoked_at: null,
      created_at: null,
      updated_at: null,
      entitled_modules: ['projects'],
    },
    features: [],
    modules: [],
    modulesErrorCode: null,
  }
}

const ok = (data: unknown) => Response.json({ data, error: null })

vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input))
  const headers = new Headers(init?.headers)
  state.log.push(`${init?.method ?? 'GET'} ${url.pathname}`)
  const id = (headers.get('cookie') ?? '').split('=')[1] ?? ''

  if (url.pathname === '/identity/session') return ok(person(id, `org_${id}`))
  if (url.pathname === '/local/auth/session')
    return ok({
      user: person(id || 'usr_local', 'org_local').user,
      organization: {
        id: 'org_usr_local',
        name: 'Local',
        slug: 'local',
        role: 'admin',
      },
    })
  if (url.pathname === '/v1/host/platform/access/start') {
    const token = headers.get('x-projects-user-token') ?? ''
    const answer = state.starts[token]
    if (answer) return Response.json(answer, { status: 401 })
    const userId = token.startsWith('token-') ? token.slice(6) : 'usr_local'
    return ok({ ...accessStart(userId, `org_${userId}`), ...state.change })
  }
  if (url.pathname.endsWith('/app-frame'))
    return ok({
      customModules: [],
      workspace: null,
      unreadNotificationCount: 0,
      triageTeams: [],
      preferences: { interaction: null, theme: null },
      unavailable: [],
    })
  throw new Error(`Unexpected request: ${url.pathname}`)
})

const { getProjectsContextResult } = await import('./context.js')
const { resolveAccessContext } = await import('./access-context.js')
const { requireAppAccess } = await import('./require-projects-context.js')
const { requireApiPermission } = await import('./api-permission.js')
const { resolveTeamActorMembershipId } = await import('@/lib/teams/actor')
const { readShellFrame } = await import('@/lib/shell/shell-frame')

let sequence = 0

/** A new request from a person: its own store and, hosted, its own cookie. */
function newRequest(userId = `usr_${++sequence}`) {
  state.request = {}
  state.log = []
  state.cookies = state.local
    ? { 'projects-local-session': 'local-token' }
    : { session: userId }
  return userId
}

/** What the signed-in layout does, then a page's own check. */
async function fullLoad() {
  const result = await getProjectsContextResult()
  if (result.status !== 'ok') throw new Error(result.status)
  const { userId, orgId } = result.context
  await resolveAccessContext(userId, orgId)
  const beforeFrame = [...state.log]
  await readShellFrame({ organizationId: orgId, userId, roleKeys: [] })
  await requireAppAccess({ permission: 'projects.view' })
  await resolveTeamActorMembershipId(orgId, userId)
  return { beforeFrame, userId, orgId }
}

beforeEach(() => {
  state.local = false
  state.starts = {}
  state.change = {}
})

describe('requests before a signed-in page', () => {
  it('are the session and one access read, and the frame adds one', async () => {
    newRequest()

    const { beforeFrame, orgId } = await fullLoad()

    expect(beforeFrame).toEqual([
      'GET /identity/session',
      'POST /v1/host/platform/access/start',
    ])
    expect(state.log).toEqual([
      ...beforeFrame,
      `GET /v1/organizations/${orgId}/app-frame`,
    ])
  })

  it('read access again on the next request, but not the session', async () => {
    const userId = newRequest()
    await fullLoad()
    newRequest(userId)

    await requireAppAccess({ permission: 'projects.view' })

    expect(state.log).toEqual(['POST /v1/host/platform/access/start'])
  })

  it('are the same two for an API route', async () => {
    newRequest()

    const access = await requireApiPermission('projects.view')

    expect(access.response).toBeNull()
    expect(state.log).toEqual([
      'GET /identity/session',
      'POST /v1/host/platform/access/start',
    ])
  })

  it('are the same two with local identity', async () => {
    state.local = true
    newRequest()

    const access = await requireApiPermission('projects.view')

    expect(access.response).toBeNull()
    expect(state.log).toEqual([
      'GET /local/auth/session',
      'POST /v1/host/platform/access/start',
    ])
  })

  it('never carry one person’s answer into another’s request', async () => {
    const first = newRequest()
    const one = state.request
    const oneCookies = state.cookies
    await getProjectsContextResult()
    const second = newRequest()
    const other = await getProjectsContextResult()

    state.request = one
    state.cookies = oneCookies
    const again = await getProjectsContextResult()

    expect(other).toMatchObject({
      context: { userId: second, orgId: `org_${second}` },
    })
    expect(again).toMatchObject({
      context: { userId: first, orgId: `org_${first}` },
    })
  })
})

describe('access results', () => {
  it.each([
    [
      'a disabled account',
      { user: { id: 'usr_x', status: 'disabled' } },
      'signed-out',
    ],
    [
      'an inactive membership',
      {
        memberships: [
          membershipRow('mem', 'org_usr_x', { status: 'inactive' }),
        ],
      },
      'no-organization',
    ],
    [
      'an inactive organization',
      {
        memberships: [
          membershipRow('mem', 'org_usr_x', {
            organization: {
              id: 'org_usr_x',
              name: 'x',
              slug: 'x',
              status: 'inactive',
              logo_url: null,
            },
          }),
        ],
      },
      'no-organization',
    ],
  ])('answer %s as before', async (_case, change, status) => {
    state.change = change
    newRequest('usr_x')

    await expect(getProjectsContextResult()).resolves.toEqual({ status })
  })

  it('send a refused session to sign in again', async () => {
    const userId = newRequest()
    state.starts[`token-${userId}`] = {
      data: null,
      error: { code: 'auth/invalid-token', message: 'Ended.' },
    }

    await expect(getProjectsContextResult()).resolves.toEqual({
      status: 'signed-out',
      rejected: true,
    })
    await expect(
      requireAppAccess({ permission: 'projects.view' })
    ).rejects.toThrow('NEXT_REDIRECT:/login?reauth=1')
    expect((await requireApiPermission('projects.view')).response?.status).toBe(
      401
    )
  })

  it('report a failed access read as an outage, not a sign-out', async () => {
    const userId = newRequest()
    state.starts[`token-${userId}`] = {
      data: null,
      error: { code: 'projects/identity-unavailable', message: 'Down.' },
    }

    await expect(getProjectsContextResult()).resolves.toEqual({
      status: 'unavailable',
    })
    expect((await requireApiPermission('projects.view')).response?.status).toBe(
      503
    )
  })
})
