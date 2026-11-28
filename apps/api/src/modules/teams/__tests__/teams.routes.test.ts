import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { SessionIdentityUnavailable } from '../../../platform/identity-unavailable.js'
import * as identity from '../../../platform/team-identity.js'
import * as repository from '../teams.repository.js'
import * as service from '../teams.service.js'
import { createTeamsRouter } from '../teams.routes.js'
import { createProjectTeamsRouter } from '../project-teams.routes.js'
import { unavailableTeamEntitlements } from '../team-entitlements.js'
import * as coreGroups from '../../../platform/core-groups.js'

vi.mock('../../../platform/team-identity.js', async () => ({
  ...(await vi.importActual<
    typeof import('../../../platform/team-identity.js')
  >('../../../platform/team-identity.js')),
  loadCoreTeamPeople: vi.fn(),
  resolveTeamFlags: vi.fn(),
}))
vi.mock('../../../platform/core-groups.js', () => ({
  readCoreGroupSnapshot: vi.fn(async () => ({
    id: 'g1',
    organizationId: 'org1',
    membershipIds: ['m2'],
  })),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 't1' }),
}))
vi.mock('../../tenants/tenants.repository.js', () => ({
  retrieveByOrganization: vi.fn(async () => ({ id: 't1' })),
}))
vi.mock('../../projects/projects.repository.js', () => ({
  retrieve: vi.fn(async (_tenantId: string, projectId: string) => ({
    id: projectId,
    tenantId: 't1',
    key: 'PRJ',
    visibility: 'organization',
  })),
  retrieveByKey: vi.fn(async (_tenantId: string, projectRef: string) => ({
    id: projectRef,
    tenantId: 't1',
    key: 'PRJ',
    visibility: 'organization',
  })),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    tenant: { findUnique: vi.fn(async () => ({ organizationId: 'org1' })) },
    projectMember: { findMany: vi.fn(async () => []) },
    projectTeam: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../teams.repository.js', () => ({
  listForPrincipal: vi.fn(async () => []),
  prisma: {
    teamMembership: { findMany: vi.fn(async () => []) },
    projectMember: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../teams.service.js', async () => ({
  ...(await vi.importActual<typeof import('../teams.service.js')>(
    '../teams.service.js'
  )),
  create: vi.fn(async () => ({ id: 'team1' })),
  update: vi.fn(async () => ({ id: 'team1' })),
  retrieve: vi.fn(async () => ({ id: 'team1' })),
  listProjectTeams: vi.fn(async () => []),
  attachProjectTeam: vi.fn(async () => ({ id: 'projectTeam1' })),
  removeProjectTeam: vi.fn(async () => ({ removed: true })),
  assertTeamOwner: vi.fn(async () => true),
  createGroupBinding: vi.fn(async () => ({
    binding: { id: 'binding1' },
    sync: {},
  })),
  listGroupBindings: vi.fn(async () => []),
  retrieveGroupBinding: vi.fn(async () => ({ orgGroupId: 'g1' })),
  syncGroupBinding: vi.fn(async () => ({
    binding: { id: 'binding1' },
    sync: {},
  })),
  markGroupBindingSyncFailed: vi.fn(async () => ({
    id: 'binding1',
    lastSyncStatus: 'failed',
  })),
  previewGroupUnbind: vi.fn(async () => ({ bindingId: 'binding1' })),
  unbindGroup: vi.fn(async () => ({ bindingId: 'binding1' })),
  previewParentChange: vi.fn(async () => ({ change: { teamId: 'team1' } })),
  changeParent: vi.fn(async () => ({ id: 'team1', parentTeamId: 'parent1' })),
}))
const person = {
  membershipId: 'm1',
  userId: 'u1',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['teams.create', 'teams.manage-hierarchy', 'members.view'],
}
const app = express()
app.use(express.json())
// Simulates a principal that has already passed the real session guard.
app.use((req, res, next) => {
  if (req.header('test-session'))
    res.locals.session = {
      userId: 'u1',
      organizationId: 'org1',
      permissions: [],
      modules: [],
    }
  next()
})
app.use(
  '/v1/organizations/:organizationId/teams',
  createTeamsRouter(async () => ({
    maxTeams: 10,
    groupSync: true,
    maxHierarchyDepth: 4,
  }))
)
app.use(
  '/v1/no-entitlements/:organizationId/teams',
  createTeamsRouter(unavailableTeamEntitlements)
)
app.use(
  '/v1/no-group-entitlement/:organizationId/teams',
  createTeamsRouter(async () => ({ maxTeams: 10, groupSync: false }))
)
app.use(
  '/v1/organizations/:organizationId/projects/:projectId/teams',
  createProjectTeamsRouter()
)
app.use(errorHandler)
const root = '/v1/organizations/org1/teams'
const auth = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'm1',
}

beforeEach(() => {
  vi.clearAllMocks()
  person.permissions = [
    'teams.create',
    'teams.manage-hierarchy',
    'members.view',
  ]
  vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
  vi.mocked(repository.listForPrincipal).mockResolvedValue([])
  vi.mocked(repository.prisma.teamMembership.findMany).mockResolvedValue([])
  vi.mocked(repository.prisma.projectMember.findMany).mockResolvedValue([])
  vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
    new Set([
      'projects_teams_schema',
      'projects_team_group_sync',
      'projects_team_hierarchy',
    ])
  )
})
describe('gated Teams API', () => {
  it('passes triage settings through the existing Team update path', async () => {
    const result = await request(app).patch(`${root}/team1`).set(auth)
      .send({ triageEnabled: true, triageApiEnabled: true })
    expect(result.status).toBe(200)
    expect(service.update).toHaveBeenCalledWith(
      expect.anything(), 'team1', { triageEnabled: true, triageApiEnabled: true },
      expect.anything(), expect.anything(), undefined
    )
  })
  it('projects Core people onto Teams the acting administrator can discover', async () => {
    vi.mocked(repository.listForPrincipal).mockResolvedValue([
      { id: 'team1', tenantId: 't1', name: 'Platform', key: 'PLAT' } as never,
    ])
    vi.mocked(repository.prisma.teamMembership.findMany).mockResolvedValue([
      {
        membershipId: 'm1',
        effectiveRole: 'owner',
        team: { id: 'team1', name: 'Platform', key: 'PLAT' },
        sources: [],
      },
    ] as never)
    vi.mocked(repository.prisma.projectMember.findMany).mockResolvedValue([
      {
        membershipId: 'm1',
        role: 'viewer',
        project: { id: 'p1', name: 'Launch' },
      },
    ] as never)
    const response = await request(app).get(`${root}/people`).set(auth)
    expect(response.status).toBe(200)
    expect(response.body.data.data).toEqual([
      {
        membershipId: 'm1',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        teams: [
          {
            id: 'team1',
            name: 'Platform',
            key: 'PLAT',
            role: 'owner',
            sources: [],
          },
        ],
        projects: [{ id: 'p1', name: 'Launch', role: 'viewer' }],
      },
    ])
    expect(repository.listForPrincipal).toHaveBeenCalledWith(
      't1',
      'm1',
      expect.objectContaining({ regularMember: true })
    )
  })
  it('requires Members view permission for the People projection', async () => {
    person.permissions = ['teams.create']
    const response = await request(app).get(`${root}/people`).set(auth)
    expect(response.status).toBe(403)
    expect(repository.listForPrincipal).not.toHaveBeenCalled()
  })
  it('keeps the Core People projection available before Teams are enabled', async () => {
    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(new Set())
    const response = await request(app).get(`${root}/people`).set(auth)
    expect(response.status).toBe(200)
    expect(response.body.data.data[0]).toMatchObject({
      membershipId: 'm1',
      projectsAccess: true,
      teams: [],
    })
    expect(repository.listForPrincipal).not.toHaveBeenCalled()
  })
  it('authenticates before Core reads', async () => {
    expect((await request(app).get(root)).status).toBe(401)
    expect(identity.loadCoreTeamPeople).not.toHaveBeenCalled()
  })
  it('does not expose the rollout when the organization flag is absent', async () => {
    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(new Set())
    expect((await request(app).get(root).set(auth)).status).toBe(404)
    expect(identity.loadCoreTeamPeople).not.toHaveBeenCalled()
  })
  it('requires the Group sync flag before exposing binding routes', async () => {
    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
      new Set(['projects_teams_schema'])
    )
    expect(
      (await request(app).get(`${root}/team1/group-bindings`).set(auth)).status
    ).toBe(404)
    expect(service.listGroupBindings).not.toHaveBeenCalled()
  })
  it('previews and commits hierarchy changes only with flag, entitlement and permission', async () => {
    const preview = await request(app)
      .post(`${root}/team1/parent-preview`)
      .set(auth)
      .send({ parentTeamId: 'parent1' })
    expect(preview.status).toBe(200)
    expect(service.previewParentChange).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'team1',
      'parent1',
      expect.objectContaining({ maxHierarchyDepth: 4 }),
      [person]
    )

    const changed = await request(app)
      .put(`${root}/team1/parent`)
      .set(auth)
      .send({ parentTeamId: 'parent1', expectedUpdatedAt: 12 })
    expect(changed.status).toBe(200)
    expect(service.changeParent).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'team1',
      'parent1',
      12,
      expect.objectContaining({ maxHierarchyDepth: 4 }),
      [person]
    )

    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
      new Set(['projects_teams_schema'])
    )
    expect(
      (
        await request(app)
          .post(`${root}/team1/parent-preview`)
          .set(auth)
          .send({ parentTeamId: null })
      ).status
    ).toBe(404)
  })
  it('checks the Group sync entitlement before reading Core or mutating', async () => {
    vi.mocked(coreGroups.readCoreGroupSnapshot).mockClear()
    const result = await request(app)
      .post('/v1/no-group-entitlement/org1/teams/team1/group-bindings')
      .set(auth)
      .send({ groupId: 'g1', onUnbind: 'remove_group_sourced' })
    expect(result.status).toBe(403)
    expect(result.body.error.code).toBe('projects/team-group-sync-not-entitled')
    expect(coreGroups.readCoreGroupSnapshot).not.toHaveBeenCalled()
    expect(service.createGroupBinding).not.toHaveBeenCalled()
  })
  it('creates a binding from a complete Core snapshot after owner and entitlement checks', async () => {
    const result = await request(app)
      .post(`${root}/team1/group-bindings`)
      .set(auth)
      .send({ groupId: 'g1', onUnbind: 'remove_group_sourced' })
    expect(result.status).toBe(201)
    expect(coreGroups.readCoreGroupSnapshot).toHaveBeenCalledWith('org1', 'g1')
    expect(service.createGroupBinding).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'team1',
      'g1',
      'remove_group_sourced',
      expect.objectContaining({ membershipIds: ['m2'] }),
      [person]
    )
  })
  it('leaves binding creation untouched when the Core Group snapshot is unavailable', async () => {
    vi.mocked(coreGroups.readCoreGroupSnapshot).mockRejectedValueOnce(
      new SessionIdentityUnavailable('Core is unavailable.')
    )
    const result = await request(app)
      .post(`${root}/team1/group-bindings`)
      .set(auth)
      .send({ groupId: 'g1', onUnbind: 'remove_group_sourced' })
    expect(result.status).toBe(503)
    expect(result.body.error.code).toBe('projects/identity-unavailable')
    expect(service.createGroupBinding).not.toHaveBeenCalled()
  })
  it('records failed manual reconciliation without deleting Group sources', async () => {
    vi.mocked(coreGroups.readCoreGroupSnapshot).mockRejectedValueOnce(
      new SessionIdentityUnavailable('Core is unavailable.')
    )
    const result = await request(app)
      .post(`${root}/team1/group-bindings/binding1/sync`)
      .set(auth)
    expect(result.status).toBe(503)
    expect(service.markGroupBindingSyncFailed).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'team1',
      'binding1',
      'Core is unavailable.'
    )
    expect(service.syncGroupBinding).not.toHaveBeenCalled()
  })
  it('requires explicit actor attestation from authenticated services', async () => {
    expect(
      (
        await request(app)
          .get(root)
          .set('x-876-service-token', 'scoped-test-token')
      ).status
    ).toBe(403)
    expect(repository.listForPrincipal).not.toHaveBeenCalled()
  })
  it('resolves sessions rather than trusting client actor headers', async () => {
    expect(
      (
        await request(app)
          .get(`${root}/team1`)
          .set({
            ...auth,
            'x-actor-membership-id': 'forged',
            'test-session': '1',
          })
      ).status
    ).toBe(200)
    expect(service.retrieve).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'team1'
    )
  })
  it('filters before pagination and recognizes snake-case query conventions', async () => {
    expect(
      (
        await request(app)
          .get(`${root}?limit=2&starting_after=team0&include_retired=true`)
          .set(auth)
      ).status
    ).toBe(200)
    expect(repository.listForPrincipal).toHaveBeenCalledWith('t1', 'm1', {
      limit: 2,
      startingAfter: 'team0',
      includeRetired: true,
      regularMember: true,
    })
  })
  it('guests receive no implicit discovery', async () => {
    vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([
      { ...person, memberType: 'guest' },
    ])
    expect((await request(app).get(root).set(auth)).status).toBe(200)
    expect(repository.listForPrincipal).toHaveBeenCalledWith(
      't1',
      'm1',
      expect.objectContaining({ regularMember: false })
    )
  })
  it('inactive app assignments are denied even for an attested actor', async () => {
    vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([
      { ...person, projectsAccess: false },
    ])
    expect((await request(app).get(root).set(auth)).status).toBe(403)
  })
  it('Core outages remain 503 instead of becoming empty people or permission grants', async () => {
    vi.mocked(identity.loadCoreTeamPeople).mockRejectedValue(
      new SessionIdentityUnavailable()
    )
    const result = await request(app).get(root).set(auth)
    expect(result.status).toBe(503)
    expect(result.body.error.code).toBe('projects/identity-unavailable')
  })
  it('keeps Private Team creation disabled until access enforcement is enabled', async () => {
    const response = await request(app).post(root).set(auth).send({
      name: 'Secret',
      key: 'SEC',
      slug: 'secret',
      accessMode: 'private',
    })
    expect(response.status).toBe(404)
    expect(service.create).not.toHaveBeenCalled()
  })
  it('keeps Closed Team creation disabled until access enforcement is enabled', async () => {
    const response = await request(app).post(root).set(auth).send({
      name: 'Restricted',
      key: 'RES',
      slug: 'restricted',
      accessMode: 'closed',
    })
    expect(response.status).toBe(404)
    expect(service.create).not.toHaveBeenCalled()
  })
  it('requires the Core Private Team entitlement when private teams are enabled', async () => {
    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
      new Set([
        'projects_teams_schema',
        'projects_issue_team_required',
        'projects_private_teams',
      ])
    )
    const response = await request(app).post(root).set(auth).send({
      name: 'Secret',
      key: 'SEC',
      slug: 'secret',
      accessMode: 'private',
    })
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/team-private-not-entitled')
    expect(service.create).not.toHaveBeenCalled()
  })
  it('requires an explicit role on member role updates', async () => {
    expect(
      (await request(app).patch(`${root}/team1/members/m1`).set(auth).send({}))
        .status
    ).toBe(400)
    expect(
      (
        await request(app)
          .patch(`${root}/team1/members/m1`)
          .set(auth)
          .send({ membershipId: 'forged', role: 'owner' })
      ).status
    ).toBe(400)
  })
  it('blocks unknown guest status and missing resource entitlement contracts', async () => {
    vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([
      { ...person, memberType: 'unknown' },
    ])
    const body = { name: 'Platform', key: 'PLAT', slug: 'platform' }
    expect(
      (await request(app).post(root).set(auth).send(body)).body.error.code
    ).toBe('projects/team-membership-type-unavailable')
    vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
    vi.mocked(repository.listForPrincipal).mockResolvedValue([])
    vi.mocked(repository.prisma.teamMembership.findMany).mockResolvedValue([])
    vi.mocked(repository.prisma.projectMember.findMany).mockResolvedValue([])
    expect(
      (
        await request(app)
          .post('/v1/no-entitlements/org1/teams')
          .set(auth)
          .send(body)
      ).body.error.code
    ).toBe('projects/team-entitlements-unavailable')
    expect(service.create).not.toHaveBeenCalled()
  })
  it('creates with the Core principal and Core entitlement result', async () => {
    const result = await request(app)
      .post(root)
      .set(auth)
      .send({ name: 'Platform', key: 'PLAT', slug: 'platform' })
    expect(result.status).toBe(201)
    expect(service.create).toHaveBeenCalledWith(
      expect.objectContaining({
        membershipId: 'm1',
        activeAppAssignment: true,
      }),
      expect.objectContaining({ name: 'Platform', accessMode: 'open' }),
      expect.objectContaining({ maxTeams: 10 }),
      expect.any(Set)
    )
  })
})

describe('Project Team associations', () => {
  const projectRoot = '/v1/organizations/org1/projects/project1/teams'

  it('filters association reads through the resolved Team principal', async () => {
    const result = await request(app).get(projectRoot).set(auth)
    expect(result.status).toBe(200)
    expect(service.listProjectTeams).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1', tenantId: 't1' }),
      'project1'
    )
  })

  it('attaches an explicit Team role through the owner-authorized service', async () => {
    const result = await request(app)
      .post(projectRoot)
      .set(auth)
      .send({ teamId: 'team1', role: 'lead' })
    expect(result.status).toBe(201)
    expect(service.attachProjectTeam).toHaveBeenCalledWith(
      expect.objectContaining({ membershipId: 'm1' }),
      'project1',
      'team1',
      'lead'
    )
  })

  it('rejects malformed association roles before any mutation', async () => {
    vi.mocked(service.attachProjectTeam).mockClear()
    const result = await request(app)
      .post(projectRoot)
      .set(auth)
      .send({ teamId: 'team1', role: 'owner' })
    expect(result.status).toBe(400)
    expect(service.attachProjectTeam).not.toHaveBeenCalled()
  })
})
