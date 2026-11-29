import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  membership: vi.fn(),
  list: vi.fn(),
  add: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/teams/actor', () => ({ resolveTeamActorMembershipId: mocks.membership }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projectTeams: { list: mocks.list, add: mocks.add } },
}))

const { GET, POST } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'org1', userId: 'user1' })
  mocks.membership.mockResolvedValue('membership1')
  mocks.list.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.add.mockResolvedValue({ data: { id: 'association1' }, error: null })
})

describe('Project Team app proxy', () => {
  it('lists Teams using the Core-resolved actor Membership', async () => {
    const response = await GET(new Request('http://local'), {
      params: Promise.resolve({ projectId: 'project1' }),
    })
    expect(response.status).toBe(200)
    expect(mocks.list).toHaveBeenCalledWith('org1', 'project1', {
      actorMembershipId: 'membership1',
    })
  })

  it('attaches a Team using the server-resolved actor', async () => {
    const response = await POST(
      new NextRequest('http://local', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ teamId: 'team1', role: 'lead' }),
      }),
      { params: Promise.resolve({ projectId: 'project1' }) }
    )
    expect(response.status).toBe(201)
    expect(mocks.add).toHaveBeenCalledWith(
      'org1',
      'project1',
      { teamId: 'team1', role: 'lead' },
      { actorMembershipId: 'membership1' }
    )
  })

  it('rejects malformed association bodies before calling the Projects API', async () => {
    const response = await POST(
      new NextRequest('http://local', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ teamId: 'team1', role: 'owner' }),
      }),
      { params: Promise.resolve({ projectId: 'project1' }) }
    )
    expect(response.status).toBe(422)
    expect(mocks.add).not.toHaveBeenCalled()
  })
})
