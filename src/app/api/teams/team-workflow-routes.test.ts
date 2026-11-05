import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  resolveActor: vi.fn(),
  listTeamStates: vi.fn(),
  archiveTeamState: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.requirePermission,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.resolveActor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    workflowStates: {
      listTeamStates: mocks.listTeamStates,
      archiveTeamState: mocks.archiveTeamState,
    },
  },
}))

const { GET: list } = await import('./[teamId]/workflow-states/route.js')
const { POST: archive } = await import(
  './[teamId]/workflow-states/[stateId]/archive/route.js'
)

const context = { params: Promise.resolve({ teamId: 'team1', stateId: 'wfs1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue({ orgId: 'org1', userId: 'user1' })
  mocks.resolveActor.mockResolvedValue('mem1')
})

describe('Team workflow BFF routes', () => {
  it('forwards the actor Membership when listing', async () => {
    mocks.listTeamStates.mockResolvedValue({ data: { data: [] }, error: null })
    const response = await list(new Request('http://localhost/x'), context)
    expect(response?.status).toBe(200)
    expect(mocks.resolveActor).toHaveBeenCalledWith('org1', 'user1')
    expect(mocks.listTeamStates).toHaveBeenCalledWith('org1', 'team1', { actorMembershipId: 'mem1' })
  })

  it('forwards the actor Membership when archiving', async () => {
    mocks.archiveTeamState.mockResolvedValue({ data: { id: 'wfs1' }, error: null })
    const response = await archive(
      new NextRequest('http://localhost/x', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ replacementStateId: 'wfs2' }),
      }),
      context
    )
    expect(response?.status).toBe(200)
    expect(mocks.archiveTeamState).toHaveBeenCalledWith('org1', 'team1', 'wfs1', { replacementStateId: 'wfs2' }, { actorMembershipId: 'mem1' })
  })

  it('returns 503 without calling the API when the Membership is unresolved', async () => {
    mocks.resolveActor.mockResolvedValue(null)
    const response = await list(new Request('http://localhost/x'), context)
    expect(response?.status).toBe(503)
    expect(mocks.listTeamStates).not.toHaveBeenCalled()
  })

  it('maps identity-unavailable to 503', async () => {
    mocks.listTeamStates.mockResolvedValue({ data: null, error: { code: 'projects/identity-unavailable', message: 'x' } })
    const response = await list(new Request('http://localhost/x'), context)
    expect(response?.status).toBe(503)
  })
})
