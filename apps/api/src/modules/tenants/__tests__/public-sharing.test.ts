import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const mock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  teams: vi.fn(),
  lead: vi.fn(),
  session: vi.fn(),
  actor: vi.fn(),
  agent: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionPrincipal: mock.session,
}))
vi.mock('../../../http/person-attestation.js', () => ({
  isAgentRequest: mock.agent,
}))
vi.mock('../../software/project-access.js', () => ({
  resolveProjectActor: mock.actor,
}))
vi.mock('../../../db/index.js', () => {
  const store = {
    tenant: { findUnique: mock.get, update: mock.set },
    projectTeam: { findMany: mock.lead },
    team: { count: mock.teams },
  }
  return {
    prisma: {
      ...store,
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(store),
    },
  }
})
import * as controller from '../public-sharing.controller.js'
import { canSharePublicly } from '../public-sharing.service.js'

const app = express()
app.use(express.json())
app.get('/:organizationId/public-sharing', controller.read)
app.put('/:organizationId/public-sharing', controller.update)
app.use(errorHandler)
const url = '/own/public-sharing'
const team = { teamId: 'allowed', team: { status: 'active', retiredAt: null } }

beforeEach(() => {
  vi.resetAllMocks()
  mock.get.mockResolvedValue({
    id: 'tenant',
    publicSharingMode: 'allow',
    publicSharingTeamIds: [],
  })
  mock.session.mockReturnValue({
    organizationId: 'own',
    userId: 'usr',
    permissions: ['settings.edit'],
  })
  mock.actor.mockResolvedValue({ kind: 'person', userId: 'usr', isAdmin: true })
  mock.teams.mockResolvedValue(1)
  mock.lead.mockResolvedValue([team])
})

describe('Workspace public sharing policy', () => {
  it('requires a verified admin with settings.edit in the same organization', async () => {
    mock.session.mockReturnValueOnce(null)
    expect(
      (
        await request(app)
          .put(url)
          .set('x-actor-user-id', 'usr')
          .send({ mode: 'off', teamIds: [] })
      ).status
    ).toBe(403)
    mock.actor.mockResolvedValueOnce({
      kind: 'person',
      userId: 'usr',
      isAdmin: false,
    })
    expect((await request(app).get(url)).status).toBe(403)
    expect((await request(app).get('/other/public-sharing')).status).toBe(403)
    mock.agent.mockReturnValueOnce(true)
    expect((await request(app).get(url)).status).toBe(403)
    expect(mock.get).not.toHaveBeenCalled()
  })
  it('reads and stores an allowed-lead policy and checks every exception in-tenant', async () => {
    expect((await request(app).get(url)).body.data).toEqual({
      mode: 'allow',
      teamIds: [],
    })
    const input = { mode: 'approved-lead-teams', teamIds: ['allowed'] }
    expect((await request(app).put(url).send(input)).body.data).toEqual(input)
    expect(mock.teams).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        id: { in: ['allowed'] },
        status: 'active',
        retiredAt: null,
      },
    })
    expect(mock.set).toHaveBeenCalledWith({
      where: { id: 'tenant' },
      data: {
        publicSharingMode: 'approved-lead-teams',
        publicSharingTeamIds: ['allowed'],
      },
    })
    mock.teams.mockResolvedValueOnce(0)
    expect((await request(app).put(url).send(input)).status).toBe(422)
    expect(mock.set).toHaveBeenCalledTimes(1)
  })
  it('does not extend Team permissions to contributor roles, retired Teams, or ambiguous leads', async () => {
    mock.get.mockResolvedValue({
      publicSharingMode: 'approved-lead-teams',
      publicSharingTeamIds: ['allowed'],
    })
    expect(await canSharePublicly('tenant', 'project')).toBe(true)
    for (const leads of [
      [],
      [{ ...team, teamId: 'other' }],
      [{ ...team, team: { status: 'retired', retiredAt: 17n } }],
      [team, team],
    ]) {
      mock.lead.mockResolvedValueOnce(leads)
      expect(await canSharePublicly('tenant', 'project')).toBe(false)
    }
    expect(mock.lead).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant', projectId: 'project', role: 'lead' },
      })
    )
  })
  it('fails closed for absent rows, invalid persisted policy and an organization-wide block', async () => {
    for (const row of [
      null,
      { publicSharingMode: 'invalid', publicSharingTeamIds: [] },
      { publicSharingMode: 'off', publicSharingTeamIds: [] },
    ]) {
      mock.get.mockResolvedValueOnce(row)
      expect(await canSharePublicly('tenant', 'project')).toBe(false)
    }
    expect(mock.lead).not.toHaveBeenCalled()
  })
})
