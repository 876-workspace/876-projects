import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  resolveActor: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  putDefaults: vi.fn(),
  createIssue: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({ requireApiPermission: mocks.requirePermission }))
vi.mock('@/lib/teams/actor', () => ({ resolveTeamActorMembershipId: mocks.resolveActor }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issueTemplates: {
      list: mocks.list,
      create: mocks.create,
      putTeamDefaults: mocks.putDefaults,
      createIssue: mocks.createIssue,
    },
  },
}))

const { GET, POST } = await import('../issue-templates/route.js')
const { PUT } = await import('./[teamId]/issue-template-defaults/route.js')
const { POST: createIssue } = await import('../issue-templates/[templateId]/issues/route.js')

const json = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/x', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue({ orgId: 'org1', userId: 'user1' })
  mocks.resolveActor.mockResolvedValue('mem1')
})

describe('Issue template BFF routes', () => {
  it('forwards the actor Membership and Team filter when listing', async () => {
    mocks.list.mockResolvedValue({ data: { data: [] }, error: null })
    const response = await GET(new NextRequest('http://localhost/x?teamId=team1'))
    expect(response?.status).toBe(200)
    expect(mocks.list).toHaveBeenCalledWith('org1', { teamId: 'team1' }, { actorMembershipId: 'mem1' })
  })

  it('requires the edit permission and a verified Membership to create', async () => {
    mocks.create.mockResolvedValue({ data: { id: 'tpl1' }, error: null })
    const body = { name: 'Bug', teamId: 'team1', definition: { schemaVersion: 1, defaults: {} } }
    expect((await POST(json(body)))?.status).toBe(201)
    expect(mocks.requirePermission).toHaveBeenCalledWith('projects.edit')
    mocks.resolveActor.mockResolvedValue(null)
    expect((await POST(json(body)))?.status).toBe(503)
  })

  it('rejects an invalid definition', async () => {
    const response = await POST(json({ name: 'Bug', definition: { schemaVersion: 2, defaults: {} } }))
    expect(response?.status).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('maps a denied Team write to 404', async () => {
    mocks.putDefaults.mockResolvedValue({ data: null, error: { code: 'projects/template-not-found', message: 'no' } })
    const response = await PUT(json({ enabled: true }, 'PUT'), { params: Promise.resolve({ teamId: 'team1' }) })
    expect(response?.status).toBe(404)
    expect(mocks.putDefaults).toHaveBeenCalledWith('org1', 'team1', { enabled: true }, { actorMembershipId: 'mem1' })
  })

  it('creates from a pinned version as the acting user', async () => {
    mocks.createIssue.mockResolvedValue({ data: { id: 'iss1' }, error: null })
    const response = await createIssue(json({ title: 'Crash', version: 1 }), { params: Promise.resolve({ templateId: 'tpl1' }) })
    expect(response?.status).toBe(201)
    expect(mocks.createIssue).toHaveBeenCalledWith('org1', 'tpl1', { title: 'Crash', version: 1, creatorUserId: 'user1' }, { actorMembershipId: 'mem1' })
  })
})
