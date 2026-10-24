import { describe, expect, it, vi } from 'vitest'
import { create876ProjectsClient } from '../client'
import { create876ProjectsSessionClient } from '../session'
import { testCredential } from '../test-credential'
vi.mock('server-only', () => ({}))

const team = {
  object: 'projects.team',
  id: 'team1',
  tenantId: 't1',
  name: 'Platform',
  key: 'PLAT',
  slug: 'platform',
  description: null,
  icon: null,
  color: null,
  accessMode: 'open',
  nonMemberAccess: 'contribute',
  allowGuests: false,
  status: 'active',
  timezone: null,
  retiredAt: null,
  createdAt: 1,
  updatedAt: 1,
}
const json = (data: unknown) => Response.json({ data, error: null })
describe('typed Teams resources', () => {
  it('forwards service actor attestation separately from bodies and query filters', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(
      json({
        object: 'list',
        data: [team],
        has_more: false,
        total_count: null,
        url: '/teams',
      })
    )
    const core = create876ProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })
    expect(
      (
        await core.teams.list(
          'org 1',
          { limit: 10, startingAfter: 'team0', includeRetired: false },
          { actorMembershipId: 'm1' }
        )
      ).data?.data
    ).toEqual([team])
    expect(transport.mock.calls[0][0]).toBe(
      'https://projects.example/v1/organizations/org%201/teams?limit=10&starting_after=team0&include_retired=false'
    )
    expect(transport.mock.calls[0][1]?.headers).toMatchObject({
      'x-actor-membership-id': 'm1',
      'x-876-service-token': 'tok_test_projects',
    })
  })
  it('session Team access carries only the user bearer when no actor option is provided', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(json(team))
    const client = create876ProjectsSessionClient({
      baseUrl: 'https://projects.example',
      accessToken: 'user-token',
      fetch: transport,
    })
    expect((await client.teams.retrieve('org1', 'team1')).error).toBe(null)
    expect(transport.mock.calls[0][1]?.headers).toMatchObject({
      authorization: 'Bearer user-token',
    })
    expect(transport.mock.calls[0][1]?.headers).not.toHaveProperty(
      'x-actor-membership-id'
    )
  })
  it('keeps role changes explicit and uses the path Membership as the target', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ membershipId: 'm2', role: 'owner' }))
    const client = create876ProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })
    expect(
      (
        await client.teams.members.updateRole('org1', 'team1', 'm2', 'owner', {
          actorMembershipId: 'm1',
        })
      ).data
    ).toEqual({ membershipId: 'm2', role: 'owner' })
    expect(transport.mock.calls[0][0]).toBe(
      'https://projects.example/v1/organizations/org1/teams/team1/members/m2'
    )
    expect(transport.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ role: 'owner' })
    )
  })
  it('preserves Core availability errors instead of inventing a successful creation', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          data: null,
          error: {
            code: 'projects/team-entitlements-unavailable',
            message: 'Core Team entitlements are unavailable.',
          },
        },
        { status: 503 }
      )
    )
    const client = create876ProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })
    const result = await client.teams.create(
      'org1',
      { name: 'Platform', key: 'PLAT', slug: 'platform' },
      { actorMembershipId: 'm1' }
    )
    expect(result.error?.code).toBe('projects/team-entitlements-unavailable')
    expect(transport).toHaveBeenCalledOnce()
  })
})
