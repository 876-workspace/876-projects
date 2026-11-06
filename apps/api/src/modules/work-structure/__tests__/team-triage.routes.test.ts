import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import * as identity from '../../../platform/team-identity.js'
import * as teams from '../../teams/teams.service.js'
import * as triage from '../team-triage.service.js'
import { createTeamsRouter } from '../../teams/teams.routes.js'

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
vi.mock('../../teams/teams.service.js', async () => ({
  ...(await vi.importActual<typeof import('../../teams/teams.service.js')>(
    '../../teams/teams.service.js'
  )),
  retrieve: vi.fn(async () => ({ id: 'team1' })),
  canEditTeamIssue: vi.fn(async () => true),
}))
vi.mock('../team-triage.service.js', () => ({
  listTriage: vi.fn(),
  countTriage: vi.fn(),
  acceptTriage: vi.fn(),
  declineTriage: vi.fn(),
  duplicateTriage: vi.fn(),
  snoozeTriage: vi.fn(),
}))

const person = {
  membershipId: 'm1',
  userId: 'u1',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: [],
}
const app = express()
app.use(express.json())
app.use(
  '/v1/organizations/:organizationId/teams',
  createTeamsRouter(async () => ({ maxTeams: 10, groupSync: true }))
)
app.use(errorHandler)
const root = '/v1/organizations/org1/teams/team1/triage'
const auth = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'm1',
}
const ok = <T>(data: T) => ({ data, error: null })
const expectedCtx = {
  organizationId: 'org1',
  tenantId: 't1',
  teamId: 'team1',
  membershipId: 'm1',
  userId: 'u1',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
  vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
    new Set(['projects_teams_schema'])
  )
  vi.mocked(teams.canEditTeamIssue).mockResolvedValue(true)
})

describe('Team triage routes', () => {
  it('lists and counts after the Team is visible, forwarding the acting user', async () => {
    vi.mocked(triage.listTriage).mockResolvedValue(
      ok({ items: [], count: 0, hasMore: false })
    )
    const listed = await request(app).get(`${root}?limit=10`).set(auth)
    expect(listed.status).toBe(200)
    expect(teams.retrieve).toHaveBeenCalled()
    expect(triage.listTriage).toHaveBeenCalledWith(expectedCtx, 10)
    vi.mocked(triage.countTriage).mockResolvedValue(ok({ count: 4 }))
    const counted = await request(app).get(`${root}/count`).set(auth)
    expect(counted.body.data).toEqual({ count: 4 })
  })

  it('requires credentials', async () => {
    expect((await request(app).get(root)).status).toBe(401)
    expect(
      (await request(app).post(`${root}/T-1/accept`).send({})).status
    ).toBe(401)
  })

  it('runs each action with the acting user', async () => {
    vi.mocked(triage.acceptTriage).mockResolvedValue(
      ok({ id: 'iss_1' }) as never
    )
    vi.mocked(triage.declineTriage).mockResolvedValue(
      ok({ id: 'iss_1' }) as never
    )
    vi.mocked(triage.duplicateTriage).mockResolvedValue(ok({}) as never)
    vi.mocked(triage.snoozeTriage).mockResolvedValue(
      ok({ issueId: 'iss_1', snoozedUntil: 5 })
    )
    expect(
      (
        await request(app)
          .post(`${root}/T-1/accept`)
          .set(auth)
          .send({ assigneeUserId: 'u2' })
      ).status
    ).toBe(200)
    expect(triage.acceptTriage).toHaveBeenCalledWith(expectedCtx, 'T-1', {
      assigneeUserId: 'u2',
    })
    expect(
      (
        await request(app)
          .post(`${root}/T-1/decline`)
          .set(auth)
          .send({ reason: 'No' })
      ).status
    ).toBe(200)
    expect(triage.declineTriage).toHaveBeenCalledWith(expectedCtx, 'T-1', {
      reason: 'No',
    })
    expect(
      (
        await request(app)
          .post(`${root}/T-1/duplicate`)
          .set(auth)
          .send({ canonicalIssueRef: 'T-2' })
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .post(`${root}/T-1/snooze`)
          .set(auth)
          .send({ until: 5 })
      ).status
    ).toBe(200)
    expect(triage.snoozeTriage).toHaveBeenCalledWith(expectedCtx, 'T-1', {
      until: 5,
    })
  })

  it('rejects a decline without a reason and a caller who cannot edit', async () => {
    const empty = await request(app)
      .post(`${root}/T-1/decline`)
      .set(auth)
      .send({ reason: '  ' })
    expect(empty.status).toBeGreaterThanOrEqual(400)
    expect(triage.declineTriage).not.toHaveBeenCalled()
    vi.mocked(teams.canEditTeamIssue).mockResolvedValue(false)
    const denied = await request(app)
      .post(`${root}/T-1/accept`)
      .set(auth)
      .send({})
    expect(denied.status).toBe(403)
    expect(triage.acceptTriage).not.toHaveBeenCalled()
  })
})
