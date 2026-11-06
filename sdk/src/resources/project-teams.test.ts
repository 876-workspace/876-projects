import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))

const row = {
  object: 'projects.project_team',
  id: 'pt1',
  tenantId: 'tenant1',
  projectId: 'project1',
  teamId: 'team1',
  role: 'lead',
  createdAt: 1,
  team: {
    object: 'projects.team',
    id: 'team1',
    tenantId: 'tenant1',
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
  },
}

describe('Project Team resource', () => {
  it('scopes association reads and forwards the actor attestation', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          object: 'list',
          data: [row],
          has_more: false,
          total_count: null,
          url: '/projects/project1/teams',
        },
        error: null,
      })
    )
    const client = createProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })

    expect(
      (
        await client.projectTeams.list('org 1', 'project/1', {
          actorMembershipId: 'mem1',
        })
      ).data?.data
    ).toEqual([row])
    expect(transport.mock.calls[0][0]).toBe(
      'https://projects.example/v1/organizations/org%201/projects/project%2F1/teams'
    )
    expect(transport.mock.calls[0][1]?.headers).toMatchObject({
      'x-actor-membership-id': 'mem1',
    })
  })

  it('uses an explicit lead role when attaching a Team', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: row, error: null }))
    const client = createProjectsClient({
      baseUrl: 'https://projects.example',
      credential: testCredential().credential,
      fetch: transport,
    })

    expect(
      (
        await client.projectTeams.add(
          'org1',
          'project1',
          { teamId: 'team1', role: 'lead' },
          { actorMembershipId: 'mem1' }
        )
      ).data
    ).toEqual(row)
    expect(transport.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ teamId: 'team1', role: 'lead' })
    )
  })
})
