import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { getError } from '../../../http/errors.js'
import * as identity from '../../../platform/team-identity.js'
import * as teams from '../../teams/teams.service.js'
import * as workflow from '../team-workflow.service.js'
import * as cycleSettings from '../team-cycle-settings.service.js'
import { createTeamsRouter } from '../../teams/teams.routes.js'
import { TeamOperationError } from '../../teams/teams.service.js'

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
  assertTeamOwner: vi.fn(async () => true),
}))
vi.mock('../team-workflow.service.js', () => ({
  listTeamWorkflowStates: vi.fn(),
  customizeTeamWorkflow: vi.fn(),
  createTeamWorkflowState: vi.fn(),
  updateTeamWorkflowState: vi.fn(),
  reorderTeamWorkflowStates: vi.fn(),
  archiveTeamWorkflowState: vi.fn(),
}))

vi.mock('../team-cycle-settings.service.js', () => ({
  getSettings: vi.fn(),
  putSettings: vi.fn(),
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
const root = '/v1/organizations/org1/teams/team1/workflow-states'
const auth = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'm1',
}
const state = { object: 'projects.workflow-state', id: 'wfs_1' }
const ok = <T>(data: T) => ({ data, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
  vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
    new Set(['projects_teams_schema'])
  )
  vi.mocked(teams.assertTeamOwner).mockResolvedValue(true)
})

describe('Team workflow-state routes', () => {
  it('reads cycle settings only after Team visibility is checked', async () => {
    vi.mocked(cycleSettings.getSettings).mockResolvedValue(
      ok({ enabled: false }) as never
    )
    const response = await request(app)
      .get('/v1/organizations/org1/teams/team1/cycle-settings')
      .set(auth)
    expect(response.status).toBe(200)
    expect(teams.retrieve).toHaveBeenCalled()
    expect(cycleSettings.getSettings).toHaveBeenCalledWith('t1', 'team1')
  })

  it('requires Team ownership to change cycle settings', async () => {
    vi.mocked(teams.assertTeamOwner).mockRejectedValue(
      new TeamOperationError('projects/team-not-found')
    )
    const response = await request(app)
      .put('/v1/organizations/org1/teams/team1/cycle-settings')
      .set(auth)
      .send({})
    expect(response.status).toBe(404)
    expect(cycleSettings.putSettings).not.toHaveBeenCalled()
  })

  it('validates cadence bounds and timezone before saving settings', async () => {
    const body = {
      enabled: true,
      durationWeeks: 2,
      cooldownWeeks: 0,
      startWeekday: 1,
      timezone: 'America/New_York',
      upcomingCount: 2,
      autoAddActiveIssues: false,
      rollover: true,
    }
    vi.mocked(cycleSettings.putSettings).mockResolvedValue(ok(body) as never)
    const url = '/v1/organizations/org1/teams/team1/cycle-settings'
    expect(
      (
        await request(app)
          .put(url)
          .set(auth)
          .send({ ...body, timezone: 'invalid' })
      ).status
    ).toBe(400)
    expect(
      (
        await request(app)
          .put(url)
          .set(auth)
          .send({ ...body, durationWeeks: 9 })
      ).status
    ).toBe(400)
    expect((await request(app).put(url).set(auth).send(body)).status).toBe(200)
    expect(cycleSettings.putSettings).toHaveBeenCalledTimes(1)
  })
  it('lists Team-owned states', async () => {
    vi.mocked(workflow.listTeamWorkflowStates).mockResolvedValue(
      ok([state]) as never
    )
    const response = await request(app).get(root).set(auth)
    expect(response.status).toBe(200)
    expect(workflow.listTeamWorkflowStates).toHaveBeenCalledWith('org1', 'team1')
  })

  it('customizes the Team workflow after the owner check', async () => {
    vi.mocked(workflow.customizeTeamWorkflow).mockResolvedValue(
      ok([state]) as never
    )
    const response = await request(app).post(`${root}/customize`).set(auth)
    expect(response.status).toBe(200)
    expect(teams.assertTeamOwner).toHaveBeenCalled()
    expect(workflow.customizeTeamWorkflow).toHaveBeenCalledWith('org1', 'team1')
  })

  it('hides Team workflow management from non-owners', async () => {
    vi.mocked(teams.assertTeamOwner).mockRejectedValue(
      new TeamOperationError('projects/team-not-found')
    )
    const response = await request(app).post(`${root}/customize`).set(auth)
    expect(response.status).toBe(404)
    expect(workflow.customizeTeamWorkflow).not.toHaveBeenCalled()
  })

  it('creates a state and validates the body', async () => {
    vi.mocked(workflow.createTeamWorkflowState).mockResolvedValue(
      ok(state) as never
    )
    const created = await request(app)
      .post(root)
      .set(auth)
      .send({ key: 'review', name: 'Review', category: 'started', color: '#fff' })
    expect(created.status).toBe(201)
    const invalid = await request(app)
      .post(root)
      .set(auth)
      .send({ key: 'Bad Key', name: 'Review', category: 'started', color: '#fff' })
    expect(invalid.status).toBe(400)
    expect(workflow.createTeamWorkflowState).toHaveBeenCalledTimes(1)
  })

  it('accepts triage as a Team workflow state category', async () => {
    vi.mocked(workflow.createTeamWorkflowState).mockResolvedValue(ok(state) as never)
    const response = await request(app)
      .post(root)
      .set(auth)
      .send({ key: 'triage', name: 'Triage', category: 'triage', color: '#fff' })
    expect(response.status).toBe(201)
    expect(workflow.createTeamWorkflowState).toHaveBeenCalledWith(
      'org1', 'team1', expect.objectContaining({ category: 'triage' })
    )
  })

  it('renames and recolors a state but refuses a category change', async () => {
    vi.mocked(workflow.updateTeamWorkflowState).mockResolvedValue(
      ok(state) as never
    )
    const patched = await request(app)
      .patch(`${root}/wfs_1`)
      .set(auth)
      .send({ name: 'In review', color: '#123456' })
    expect(patched.status).toBe(200)
    expect(workflow.updateTeamWorkflowState).toHaveBeenCalledWith(
      'org1',
      'team1',
      'wfs_1',
      { name: 'In review', color: '#123456' }
    )
    const category = await request(app)
      .patch(`${root}/wfs_1`)
      .set(auth)
      .send({ category: 'completed' })
    expect(category.status).toBe(400)
  })

  it('reorders states', async () => {
    vi.mocked(workflow.reorderTeamWorkflowStates).mockResolvedValue(
      ok([state]) as never
    )
    const response = await request(app)
      .post(`${root}/reorder`)
      .set(auth)
      .send({ stateIds: ['wfs_2', 'wfs_1'] })
    expect(response.status).toBe(200)
    expect(workflow.reorderTeamWorkflowStates).toHaveBeenCalledWith(
      'org1',
      'team1',
      ['wfs_2', 'wfs_1']
    )
  })

  it('archives with a replacement and surfaces a missing one as 409', async () => {
    vi.mocked(workflow.archiveTeamWorkflowState).mockResolvedValueOnce(
      ok({ id: 'wfs_1', movedIssueCount: 2 }) as never
    )
    const archived = await request(app)
      .post(`${root}/wfs_1/archive`)
      .set(auth)
      .send({ replacementStateId: 'wfs_2' })
    expect(archived.status).toBe(200)
    expect(workflow.archiveTeamWorkflowState).toHaveBeenCalledWith(
      'org1',
      'team1',
      'wfs_1',
      'wfs_2',
      { type: 'system', id: 'm1' }
    )
    vi.mocked(workflow.archiveTeamWorkflowState).mockResolvedValueOnce({
      data: null,
      error: getError('projects/workflow-state-replacement-required'),
    })
    const missing = await request(app).post(`${root}/wfs_1/archive`).set(auth)
    expect(missing.status).toBe(409)
    expect(missing.body.error.code).toBe(
      'projects/workflow-state-replacement-required'
    )
  })
})
