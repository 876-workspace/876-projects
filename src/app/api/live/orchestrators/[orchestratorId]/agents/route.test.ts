import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), agents: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { live: { orchestrators: { agents: mocks.agents } } },
}))
import { GET } from './route.js'

const get = (query: string) =>
  GET(new Request(`https://projects.example/api/live?${query}`), {
    params: Promise.resolve({ orchestratorId: 'agex_1' }),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.agents.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('live record routes', () => {
  it('does not call the API without access', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await get('')).status).toBe(403)
    expect(mocks.agents).not.toHaveBeenCalled()
  })

  it('refuses an organization in the query', async () => {
    expect((await get('organization=org_2')).status).toBe(422)
    expect(mocks.agents).not.toHaveBeenCalled()
  })

  it('passes on every value of a repeated parameter', async () => {
    await get('state[]=running&state[]=queued')
    expect(mocks.agents).toHaveBeenCalledWith(
      'org_1',
      'agex_1',
      { state: ['running', 'queued'], expand: undefined },
      expect.anything()
    )
  })
})
