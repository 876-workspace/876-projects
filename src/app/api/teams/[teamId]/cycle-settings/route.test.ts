import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  resolveActor: vi.fn(),
  getSettings: vi.fn(),
  putSettings: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.requirePermission,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.resolveActor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    teamCycles: {
      getSettings: mocks.getSettings,
      putSettings: mocks.putSettings,
    },
  },
}))

const { GET, PUT } = await import('./route.js')
const ctx = { params: Promise.resolve({ teamId: 'team1' }) }
const body = {
  enabled: true,
  durationWeeks: 2,
  cooldownWeeks: 0,
  startWeekday: 1,
  timezone: 'UTC',
  upcomingCount: 2,
  autoAddActiveIssues: false,
  rollover: true,
}
const put = (value: unknown) =>
  new Request('http://localhost/x', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(value),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue({ orgId: 'org1', userId: 'user1' })
  mocks.resolveActor.mockResolvedValue('mem1')
})

describe('Team cycle settings BFF route', () => {
  it('reads with projects.view and forwards the acting Membership', async () => {
    mocks.getSettings.mockResolvedValue({ data: body, error: null })
    const response = (await GET(new Request('http://localhost/x'), ctx)) as Response
    expect(response.status).toBe(200)
    expect(mocks.requirePermission).toHaveBeenCalledWith('projects.view')
    expect(mocks.getSettings).toHaveBeenCalledWith('org1', 'team1', {
      actorMembershipId: 'mem1',
    })
  })

  it('writes with projects.edit and rejects invalid input', async () => {
    mocks.putSettings.mockResolvedValue({ data: body, error: null })
    expect((await PUT(put(body), ctx) as Response).status).toBe(200)
    expect(mocks.requirePermission).toHaveBeenCalledWith('projects.edit')
    expect(mocks.putSettings).toHaveBeenCalledWith('org1', 'team1', body, {
      actorMembershipId: 'mem1',
    })
    expect((await PUT(put({ ...body, durationWeeks: 9 }), ctx) as Response).status).toBe(422)
  })

  it('fails closed without a verified Membership', async () => {
    mocks.resolveActor.mockResolvedValue(null)
    expect(((await GET(new Request('http://localhost/x'), ctx)) as Response).status).toBe(503)
    expect(mocks.getSettings).not.toHaveBeenCalled()
  })
})
