import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { createProjectsSessionClient } from '../session.js'
import { testCredential } from '../test-credential.js'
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
  triageEnabled: false,
  triageApiEnabled: false,
  triageOwnerUserId: null,
  triageRotationUserIds: [],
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
    const core = createProjectsClient({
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
    const client = createProjectsSessionClient({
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
    const client = createProjectsClient({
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
  it('supports hierarchy previews and applies against the preview version', async () => {
    const preview = {
      change: {
        teamId: 'team1',
        fromParentTeamId: null,
        toParentTeamId: 'parent1',
        affectedTeamIds: ['team1', 'child1'],
        currentDepth: 1,
        resultingDepth: 2,
      },
      teamUpdatedAt: 12,
      membershipEffects: {
        eligibleDescendantMemberships: 2,
        guestMembershipsExempt: 1,
        ineligibleMemberships: 0,
        parentMembershipSourcesAdded: 2,
        parentMembershipSourcesRemoved: 0,
      },
      inheritedConfigurations: { workflowConflicts: [], cycleConflicts: [] },
    }
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(preview))
      .mockResolvedValueOnce(json({ ...team, parentTeamId: 'parent1' }))
    const client = createProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })
    expect(
      (
        await client.teams.hierarchy.previewParentChange(
          'org1',
          'team1',
          'parent1',
          { actorMembershipId: 'm1' }
        )
      ).data
    ).toEqual(preview)
    expect(transport.mock.calls[0][0]).toBe(
      'https://projects.example/v1/organizations/org1/teams/team1/parent-preview'
    )
    expect(transport.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ parentTeamId: 'parent1' })
    )
    const changed = await client.teams.hierarchy.changeParent(
      'org1',
      'team1',
      'parent1',
      12,
      { actorMembershipId: 'm1' }
    )
    expect(changed.data?.parentTeamId).toBe('parent1')
    expect(transport.mock.calls[1][1]?.body).toBe(
      JSON.stringify({ parentTeamId: 'parent1', expectedUpdatedAt: 12 })
    )
  })
})
