import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  actor: vi.fn(),
  retire: vi.fn(),
  restore: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.auth,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { teams: { retire: mocks.retire, restore: mocks.restore } },
}))

import { POST } from './route'

const context = { params: Promise.resolve({ teamId: 'team_1' }) }
const statusRequest = (body: object) =>
  new Request('http://localhost/lifecycle', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.actor.mockResolvedValue('mem_1')
  mocks.retire.mockResolvedValue({
    data: { id: 'team_1', status: 'retired' },
    error: null,
  })
  mocks.restore.mockResolvedValue({
    data: { id: 'team_1', status: 'active' },
    error: null,
  })
})

describe('Team lifecycle BFF', () => {
  it.each([
    ['retired', 'retire'],
    ['active', 'restore'],
  ] as const)(
    'requires edit and uses the attested Membership to set %s',
    async (status, operation) => {
      const response = await POST(statusRequest({ status }), context)
      expect(response.status).toBe(200)
      expect(mocks.auth).toHaveBeenCalledWith('projects.edit')
      expect(mocks.actor).toHaveBeenCalledWith('org_1', 'usr_1')
      expect(mocks[operation]).toHaveBeenCalledWith('org_1', 'team_1', {
        actorMembershipId: 'mem_1',
      })
      expect((await response.json()).data.status).toBe(status)
    }
  )

  it('fails closed on missing permission or Membership', async () => {
    mocks.auth.mockResolvedValueOnce({
      response: Response.json({ error: 'denied' }, { status: 403 }),
    })
    expect(
      (await POST(statusRequest({ status: 'retired' }), context)).status
    ).toBe(403)
    mocks.actor.mockResolvedValueOnce(null)
    expect(
      (await POST(statusRequest({ status: 'retired' }), context)).status
    ).toBe(503)
    expect(mocks.retire).not.toHaveBeenCalled()
  })

  it('rejects actor overrides and unsupported transitions', async () => {
    expect(
      (
        await POST(
          statusRequest({ status: 'retired', actorMembershipId: 'forged' }),
          context
        )
      ).status
    ).toBe(422)
    expect(
      (await POST(statusRequest({ status: 'deleted' }), context)).status
    ).toBe(422)
    expect(mocks.retire).not.toHaveBeenCalled()
    expect(mocks.restore).not.toHaveBeenCalled()
  })

  it('preserves not-found and final-owner responses from the owning API', async () => {
    const denied = {
      code: 'projects/team-not-found',
      message: 'Team not found',
    }
    const conflict = {
      code: 'projects/team-final-owner',
      message: 'An active Team must retain an active owner.',
    }
    mocks.retire.mockResolvedValueOnce({ data: null, error: denied })
    mocks.restore.mockResolvedValueOnce({ data: null, error: conflict })
    expect(
      (await POST(statusRequest({ status: 'retired' }), context)).status
    ).toBe(404)
    const response = await POST(statusRequest({ status: 'active' }), context)
    expect(response.status).toBe(409)
    expect((await response.json()).error).toEqual(conflict)
  })
})
