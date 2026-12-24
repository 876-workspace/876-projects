import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  auth: vi.fn(),
  retrieve: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.auth,
  requireApiPermission: mocks.dashboard,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { homeDashboard: { retrieve: mocks.retrieve } },
}))
import { GET } from './route'
const authorized = { response: null, orgId: 'org_1', userId: 'user_1' }
const feed = {
  windowSeconds: 86400,
  scope: 'projects',
  scopes: [],
  counts: { total: 0, agents: 0, people: 0 },
  rows: [],
}
const request = (q: string) =>
  new Request(`https://projects.example.test/api/home/recently-completed?${q}`)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.dashboard.mockResolvedValue(authorized)
  mocks.auth.mockResolvedValue(authorized)
  mocks.retrieve.mockResolvedValue({
    data: { recentlyCompleted: feed, myIssues: ['not returned'] },
    error: null,
  })
})
describe('Home recently completed route', () => {
  it('returns only the requested scoped feed using the session organization and user', async () => {
    const req = request('completed=projects')
    const response = await GET(req)
    expect(mocks.dashboard).toHaveBeenCalledWith('dashboard.view')
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'issues',
      permission: 'issues.view',
    })
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      {
        assigneeUserId: 'user_1',
        completedScope: 'projects',
      },
      { signal: req.signal }
    )
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ data: feed, error: null })
  })
  it('leaves the default view to the service', async () => {
    const req = request('')
    await GET(req)
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      { assigneeUserId: 'user_1' },
      { signal: req.signal }
    )
  })
  it('answers 422 for a team view the service refuses', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-issue-filter', message: 'Filter.' },
    })
    const response = await GET(request('completed=team:xyz'))
    expect(mocks.retrieve).toHaveBeenCalledWith(
      'org_1',
      { assigneeUserId: 'user_1', completedScope: 'team:xyz' },
      expect.anything()
    )
    expect(response.status).toBe(422)
    expect((await response.json()).error.message).toBe(
      'Choose a valid completed-work view.'
    )
  })
  it('denies callers without issue access before reading data', async () => {
    mocks.auth.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await GET(request('completed=mine'))).status).toBe(403)
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
  it('rejects invalid scope or caller-supplied tenant/identity', async () => {
    expect((await GET(request('completed=everything'))).status).toBe(422)
    expect((await GET(request('completed=everyone&orgId=other'))).status).toBe(
      422
    )
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })
})
