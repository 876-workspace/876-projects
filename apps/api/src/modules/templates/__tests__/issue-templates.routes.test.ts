import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import * as identity from '../../../platform/team-identity.js'
import * as teams from '../../teams/teams.service.js'
import * as issueService from '../../issues/index.js'
import * as service from '../issue-templates.service.js'
import { createIssueWithTemplate } from '../issue-templates.controller.js'
import { createTemplatesRouter } from '../templates.routes.js'

vi.mock('../../../platform/team-identity.js', async () => ({
  ...(await vi.importActual<typeof import('../../../platform/team-identity.js')>(
    '../../../platform/team-identity.js'
  )),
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
  canReadTeamIssue: vi.fn(),
  assertTeamOwner: vi.fn(),
  canCreateIssueForTeam: vi.fn(),
  teamIssueAudience: vi.fn(),
  listReadableTeamIds: vi.fn(),
}))
vi.mock('../issue-templates.service.js', () => ({
  listIssueTemplates: vi.fn(),
  createIssueTemplate: vi.fn(),
  retrieveIssueTemplate: vi.fn(),
  updateIssueTemplate: vi.fn(),
  removeIssueTemplate: vi.fn(),
  listIssueTemplateVersions: vi.fn(),
  getTeamIssueTemplateDefaults: vi.fn(),
  putTeamIssueTemplateDefaults: vi.fn(),
  createIssueFromTemplate: vi.fn(),
  resolveDefaultIssueTemplateId: vi.fn(),
}))
vi.mock('../../issues/index.js', async () => ({
  ...(await vi.importActual<typeof import('../../issues/index.js')>(
    '../../issues/index.js'
  )),
  create: vi.fn(),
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
app.post('/v1/organizations/:organizationId/issues', createIssueWithTemplate)
app.use('/v1/organizations/:organizationId', createTemplatesRouter())
app.use(errorHandler)
const root = '/v1/organizations/org1'
const auth = {
  'x-876-service-token': 'scoped-test-token',
  'x-actor-membership-id': 'm1',
}
const ok = <T>(data: T) => ({ data, error: null })
const row = {
  id: 'tpl1',
  name: 'Bug',
  description: null,
  teamId: 'team1',
  currentVersion: 1,
  definition: { schemaVersion: 1, defaults: {} },
  createdAt: 10,
  updatedAt: 10,
}
const definition = { schemaVersion: 1, defaults: {} }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(identity.loadCoreTeamPeople).mockResolvedValue([person])
  vi.mocked(identity.resolveTeamFlags).mockResolvedValue(
    new Set(['projects_teams_schema', 'projects_team_access_enforcement'])
  )
  vi.mocked(teams.canReadTeamIssue).mockResolvedValue(true)
  vi.mocked(teams.assertTeamOwner).mockResolvedValue(true)
  vi.mocked(teams.canCreateIssueForTeam).mockResolvedValue(true)
  vi.mocked(teams.listReadableTeamIds).mockResolvedValue(['team1'])
  vi.mocked(service.retrieveIssueTemplate).mockResolvedValue(ok(row) as never)
})

describe('Issue template routes', () => {
  it('requires Team ownership to create a Team template', async () => {
    vi.mocked(service.createIssueTemplate).mockResolvedValue(ok(row) as never)
    const response = await request(app)
      .post(`${root}/issue-templates`)
      .set(auth)
      .send({ name: 'Bug', teamId: 'team1', definition })
    expect(response.status).toBe(201)
    expect(teams.assertTeamOwner).toHaveBeenCalledWith(expect.anything(), 'team1')
    expect(response.body.data.object).toBe('projects.issue-template')
  })

  it('denies a non-owner writing a Team template', async () => {
    vi.mocked(teams.assertTeamOwner).mockRejectedValue(
      new teams.TeamOperationError('projects/team-not-found')
    )
    const response = await request(app)
      .patch(`${root}/issue-templates/tpl1`)
      .set(auth)
      .send({ name: 'Renamed' })
    expect(response.status).toBe(404)
    expect(service.updateIssueTemplate).not.toHaveBeenCalled()
  })

  it('creates tenant-scope templates without Team ownership', async () => {
    vi.mocked(service.createIssueTemplate).mockResolvedValue(
      ok({ ...row, teamId: null }) as never
    )
    const response = await request(app)
      .post(`${root}/issue-templates`)
      .set(auth)
      .send({ name: 'Bug', definition })
    expect(response.status).toBe(201)
    expect(teams.assertTeamOwner).not.toHaveBeenCalled()
  })

  it('hides a Team template from users who cannot read the Team', async () => {
    vi.mocked(teams.canReadTeamIssue).mockResolvedValue(false)
    const response = await request(app)
      .get(`${root}/issue-templates/tpl1`)
      .set(auth)
    expect(response.status).toBe(404)
  })

  it('lists only templates in readable Teams', async () => {
    vi.mocked(service.listIssueTemplates).mockResolvedValue(
      ok([row, { ...row, id: 'tpl2', teamId: 'hidden' }, { ...row, id: 'tpl3', teamId: null }]) as never
    )
    const response = await request(app).get(`${root}/issue-templates`).set(auth)
    expect(response.body.data.data.map((item: { id: string }) => item.id)).toEqual(['tpl1', 'tpl3'])
  })

  it('requires Team ownership to change Team defaults', async () => {
    vi.mocked(teams.assertTeamOwner).mockRejectedValue(
      new teams.TeamOperationError('projects/team-not-found')
    )
    const response = await request(app)
      .put(`${root}/teams/team1/issue-template-defaults`)
      .set(auth)
      .send({ enabled: true, memberTemplateId: 'tpl1' })
    expect(response.status).toBe(404)
    expect(service.putTeamIssueTemplateDefaults).not.toHaveBeenCalled()
  })

  it('creates from a pinned version and checks Team create access', async () => {
    vi.mocked(service.createIssueFromTemplate).mockResolvedValue(ok({ id: 'issue1' }) as never)
    const response = await request(app)
      .post(`${root}/issue-templates/tpl1/issues`)
      .set(auth)
      .send({ title: 'Crash', version: 1 })
    expect(response.status).toBe(201)
    expect(service.createIssueFromTemplate).toHaveBeenCalledWith(
      'org1', 'tpl1', expect.objectContaining({ title: 'Crash', teamId: 'team1' }), expect.anything(), 1
    )
  })

  it('rejects create-from-template when the Team denies creation', async () => {
    vi.mocked(teams.canCreateIssueForTeam).mockResolvedValue(false)
    const response = await request(app)
      .post(`${root}/issue-templates/tpl1/issues`)
      .set(auth)
      .send({ title: 'Crash' })
    expect(response.status).toBe(404)
    expect(service.createIssueFromTemplate).not.toHaveBeenCalled()
  })
})

describe('Issue create with Team default templates', () => {
  beforeEach(() => {
    vi.mocked(service.createIssueFromTemplate).mockResolvedValue(ok({ id: 'issue1' }) as never)
    vi.mocked(issueService.create).mockResolvedValue(ok({ id: 'plain' }) as never)
  })

  it('applies the member default when templateId is omitted', async () => {
    vi.mocked(teams.teamIssueAudience).mockResolvedValue('members')
    vi.mocked(service.resolveDefaultIssueTemplateId).mockResolvedValue('tpl1')
    const response = await request(app).post(`${root}/issues`).set(auth).send({ title: 'A', teamId: 'team1' })
    expect(response.status).toBe(201)
    expect(service.resolveDefaultIssueTemplateId).toHaveBeenCalledWith('org1', 'team1', 'members')
    expect(service.createIssueFromTemplate).toHaveBeenCalled()
  })

  it('uses the non-member default for non-members', async () => {
    vi.mocked(teams.teamIssueAudience).mockResolvedValue('non-members')
    vi.mocked(service.resolveDefaultIssueTemplateId).mockResolvedValue('tpl2')
    await request(app).post(`${root}/issues`).set(auth).send({ title: 'A', teamId: 'team1' })
    expect(service.resolveDefaultIssueTemplateId).toHaveBeenCalledWith('org1', 'team1', 'non-members')
    expect(vi.mocked(service.createIssueFromTemplate).mock.calls[0][1]).toBe('tpl2')
  })

  it('creates a plain Issue when no default is configured', async () => {
    vi.mocked(teams.teamIssueAudience).mockResolvedValue('members')
    vi.mocked(service.resolveDefaultIssueTemplateId).mockResolvedValue(null)
    const response = await request(app).post(`${root}/issues`).set(auth).send({ title: 'A', teamId: 'team1' })
    expect(response.body.data.id).toBe('plain')
    expect(service.createIssueFromTemplate).not.toHaveBeenCalled()
  })

  it('an explicit templateId wins over the Team default', async () => {
    await request(app).post(`${root}/issues`).set(auth).send({ title: 'A', teamId: 'team1', templateId: 'tplX' })
    expect(service.resolveDefaultIssueTemplateId).not.toHaveBeenCalled()
    expect(vi.mocked(service.createIssueFromTemplate).mock.calls[0][1]).toBe('tplX')
  })
})
