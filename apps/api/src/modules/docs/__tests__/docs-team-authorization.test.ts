import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prisma,
  resolveIdentity,
  canReadTeamIssue,
  canEditTeamIssue,
  resolveProject,
} = vi.hoisted(() => ({
  prisma: {
    projectTeam: { findMany: vi.fn() },
    project: { findMany: vi.fn() },
  },
  resolveIdentity: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  resolveProject: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../../issues/issue-team-authorization.js', () => ({
  resolveIssueTeamIdentity: resolveIdentity,
}))
vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue,
  canEditTeamIssue,
  TeamOperationError: class extends Error {},
}))
vi.mock('../../projects/index.js', () => ({ resolveProject }))

const { docsTeamAuthorization, organizationDocsTeamAuthorization } =
  await import('../docs-team-authorization.js')

const identity = {
  tenantId: 'tenant_1',
  principal: { kind: 'human', tenantId: 'tenant_1', membershipId: 'mem_1' },
  flags: new Set<string>(),
}

function app() {
  const application = express()
  application.get(
    '/:organizationId/projects/:projectId/docs/pages',
    docsTeamAuthorization(),
    (_req, res) => res.json({ ok: true })
  )
  application.post(
    '/:organizationId/projects/:projectId/docs/revisions/:revisionId/publish',
    docsTeamAuthorization(),
    (_req, res) => res.json({ ok: true })
  )
  application.get(
    '/:organizationId/docs/system-map',
    organizationDocsTeamAuthorization(),
    (_req, res) =>
      res.json({ readable: [...(res.locals.readableDocsProjectIds ?? [])] })
  )
  application.post(
    '/:organizationId/glossary-terms',
    organizationDocsTeamAuthorization(),
    (_req, res) =>
      res.json({
        readable: [...(res.locals.readableDocsProjectIds ?? [])],
        editable: [...(res.locals.editableDocsProjectIds ?? [])],
      })
  )
  return application
}

beforeEach(() => {
  vi.clearAllMocks()
  resolveIdentity.mockResolvedValue(identity)
  resolveProject.mockResolvedValue({ id: 'prj_1' })
  prisma.projectTeam.findMany.mockResolvedValue([
    { teamId: 'team_a' },
    { teamId: 'team_b' },
  ])
  canReadTeamIssue.mockResolvedValue(true)
  canEditTeamIssue.mockResolvedValue(true)
})

describe('Docs Team authorization', () => {
  it('allows Project Docs only when every attached Team is readable', async () => {
    const response = await request('/org_1/projects/alpha/docs/pages')

    expect(response.status).toBe(200)
    expect(canReadTeamIssue).toHaveBeenNthCalledWith(
      1,
      identity.principal,
      'team_a'
    )
    expect(canReadTeamIssue).toHaveBeenNthCalledWith(
      2,
      identity.principal,
      'team_b'
    )
  })

  it('hides the Docs container when any attached Team is unreadable', async () => {
    canReadTeamIssue.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const response = await request('/org_1/projects/alpha/docs/pages')

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'projects/docs-page-not-found' },
    })
  })

  it('denies unscoped legacy Projects after Team ownership is required', async () => {
    resolveIdentity.mockResolvedValue({
      ...identity,
      flags: new Set(['projects_issue_team_required']),
    })
    prisma.projectTeam.findMany.mockResolvedValue([])
    const response = await request('/org_1/projects/alpha/docs/pages')

    expect(response.status).toBe(404)
    expect(canReadTeamIssue).not.toHaveBeenCalled()
  })

  it('lists only the Projects whose attached Teams are all readable', async () => {
    prisma.project.findMany.mockResolvedValue([
      { id: 'prj_1' },
      { id: 'prj_2' },
      { id: 'prj_3' },
    ])
    prisma.projectTeam.findMany.mockResolvedValue([
      { projectId: 'prj_1', teamId: 'team_a' },
      { projectId: 'prj_2', teamId: 'team_b' },
    ])
    canReadTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_a'
    )
    const response = await request('/org_1/docs/system-map')

    expect(await response.json()).toEqual({ readable: ['prj_1', 'prj_3'] })
  })

  it('requires edit access to every attached Team for Docs writes', async () => {
    canEditTeamIssue.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const response = await request(
      '/org_1/projects/alpha/docs/revisions/rev_1/publish',
      'POST'
    )

    expect(response.status).toBe(404)
    expect(canEditTeamIssue).toHaveBeenCalledTimes(2)
    expect(canReadTeamIssue).not.toHaveBeenCalled()
  })

  it('populates editableDocsProjectIds using canEditTeamIssue on organization-level writes (Should fix 1)', async () => {
    prisma.project.findMany.mockResolvedValue([
      { id: 'prj_readonly' },
      { id: 'prj_editable' },
      { id: 'prj_hidden' },
    ])
    prisma.projectTeam.findMany.mockResolvedValue([
      { projectId: 'prj_readonly', teamId: 'team_ro' },
      { projectId: 'prj_editable', teamId: 'team_rw' },
      { projectId: 'prj_hidden', teamId: 'team_none' },
    ])
    canReadTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) =>
        teamId === 'team_ro' || teamId === 'team_rw'
    )
    canEditTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_rw'
    )

    const response = await request('/org_1/glossary-terms', 'POST')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      readable: ['prj_readonly', 'prj_editable'],
      editable: ['prj_editable'],
    })
  })
})

async function request(path: string, method = 'GET') {
  const server = app().listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    return await fetch(`http://127.0.0.1:${address.port}${path}`, { method })
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
