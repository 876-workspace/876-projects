import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { SessionIdentityUnavailable } from '../../../platform/session-verifier.js'
import * as identity from '../../../platform/team-identity.js'
import * as repository from '../teams.repository.js'
import * as service from '../teams.service.js'
import { createTeamsRouter } from '../teams.routes.js'
import { unavailableTeamEntitlements } from '../team-entitlements.js'

vi.mock('../../../platform/team-identity.js', async () => ({
  ...(await vi.importActual<
    typeof import('../../../platform/team-identity.js')
  >('../../../platform/team-identity.js')),
  loadCoreTeamPeople: vi.fn(),
  resolveTeamFlags: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 't1' }),
}))
vi.mock('../../tenants/tenants.repository.js', () => ({
  retrieveByOrganization: vi.fn(async () => ({ id: 't1' })),
}))
vi.mock('../teams.repository.js', () => ({
  listForPrincipal: vi.fn(async () => []),
}))
vi.mock('../teams.service.js', async () => ({
  ...(await vi.importActual<typeof import('../teams.service.js')>(
    '../teams.service.js'
  )),
  create: vi.fn(async () => ({ id: 'team1' })),
  retrieve: vi.fn(async () => ({ id: 'team1' })),
}))
const person = {
  membershipId: 'm1',
  userId: 'u1',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.team.create'],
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
  createTeamsRouter(async () => ({ maxTeams: 10 }))
)
app.use(
  '/v1/no-entitlements/:organizationId/teams',
  createTeamsRouter(unavailableTeamEntitlements)
)
app.use(errorHandler)
const root = '/v1/organizations/org1/teams'
const auth = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'm1',
}

beforeEach(() => {
  vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
  vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
    new Set(['projects_teams_schema'])
  )
})
describe('gated Teams API', () => {
  it('authenticates before Core reads', async () => {
    expect((await request(app).get(root)).status).toBe(401)
    expect(identity.loadCoreTeamPeople).not.toHaveBeenCalled()
  })
  it('does not expose the rollout when the organization flag is absent', async () => {
    vi.mocked(identity.resolveTeamFlags).mockResolvedValue(new Set())
    expect((await request(app).get(root).set(auth)).status).toBe(404)
    expect(identity.loadCoreTeamPeople).not.toHaveBeenCalled()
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
  it('rejects Private Team creation before service mutation', async () => {
    expect(
      (
        await request(app).post(root).set(auth).send({
          name: 'Secret',
          key: 'SEC',
          slug: 'secret',
          accessMode: 'private',
        })
      ).status
    ).toBe(400)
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
      { maxTeams: 10 }
    )
  })
})
