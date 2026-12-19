import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prisma,
  resolveTenant,
  resolveProject,
  loadCoreTeamPeople,
  resolveTeamFlags,
  canReadTeamIssue,
  canEditTeamIssue,
} = vi.hoisted(() => ({
  prisma: {
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    projectTeam: { findMany: vi.fn(), count: vi.fn() },
  },
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  resolveTeamFlags: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject }))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople,
  resolveTeamFlags,
  teamPrincipal: (
    tenantId: string,
    person: {
      membershipId: string
      status: string
      projectsAccess: boolean
      memberType: 'member' | 'guest' | 'unknown'
      permissions: string[]
    }
  ) => ({
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions,
  }),
}))
vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue,
  canEditTeamIssue,
  TeamOperationError: class extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))

const { docsTeamAuthorization, organizationDocsTeamAuthorization } =
  await import('../docs-team-authorization.js')

const member = {
  membershipId: 'mem_1',
  userId: 'usr_1',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit'],
}
const admin = {
  membershipId: 'mem_admin',
  userId: 'usr_admin',
  organizationRole: 'admin',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit'],
}
const guest = {
  membershipId: 'mem_guest',
  userId: 'usr_guest',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'guest' as const,
  projectsAccess: true,
  permissions: ['projects.view'],
}

function app() {
  const application = express()
  application.use((req, res, next) => {
    const userId = req.header('x-test-user')
    if (userId) {
      res.locals.session = {
        userId,
        organizationId: 'org_1',
        permissions: [],
        modules: [],
      }
    }
    next()
  })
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
      res.json({
        readable: res.locals.readableDocsProjectIds
          ? [...res.locals.readableDocsProjectIds]
          : 'unrestricted',
      })
  )
  application.post(
    '/:organizationId/glossary-terms',
    organizationDocsTeamAuthorization(),
    (_req, res) =>
      res.json({
        readable: res.locals.readableDocsProjectIds
          ? [...res.locals.readableDocsProjectIds]
          : 'unrestricted',
        editable: res.locals.editableDocsProjectIds
          ? [...res.locals.editableDocsProjectIds]
          : 'unrestricted',
      })
  )
  return application
}

beforeEach(() => {
  vi.clearAllMocks()
  resolveTenant.mockResolvedValue({ id: 'tenant_1' })
  resolveProject.mockResolvedValue({ id: 'prj_1', key: 'PRJ' })
  resolveTeamFlags.mockResolvedValue(new Set())
  loadCoreTeamPeople.mockResolvedValue([member, admin, guest])
  prisma.project.findFirst.mockResolvedValue({
    id: 'prj_1',
    tenantId: 'tenant_1',
    visibility: 'organization',
  })
  prisma.project.findMany.mockResolvedValue([
    { id: 'prj_1', tenantId: 'tenant_1', visibility: 'organization' },
  ])
  prisma.projectMember.findFirst.mockResolvedValue(null)
  prisma.projectMember.findMany.mockResolvedValue([])
  prisma.projectTeam.findMany.mockResolvedValue([])
  prisma.projectTeam.count.mockResolvedValue(1)
  canReadTeamIssue.mockResolvedValue(true)
  canEditTeamIssue.mockResolvedValue(true)
})

describe('Docs unified project access authorization', () => {
  it('enforces project visibility without a feature flag: private hidden from members, visible to admins and roster', async () => {
    prisma.project.findFirst.mockResolvedValue({
      id: 'prj_1',
      tenantId: 'tenant_1',
      visibility: 'private',
    })
    const hidden = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_1')
    expect(hidden.status).toBe(404)
    expect(await hidden.json()).toMatchObject({
      error: { code: 'projects/docs-page-not-found' },
    })

    const adminOk = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_admin')
    expect(adminOk.status).toBe(200)

    prisma.projectMember.findFirst.mockResolvedValue({ role: 'viewer' })
    prisma.projectMember.findMany.mockResolvedValue([
      { projectId: 'prj_1', role: 'viewer' },
    ])
    const viewerRead = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_1')
    expect(viewerRead.status).toBe(200)
    const viewerWrite = await request(
      '/org_1/projects/alpha/docs/revisions/rev_1/publish',
      'POST',
      'usr_1'
    )
    expect(viewerWrite.status).toBe(403)
  })

  it('hides organization projects from guests unless granted via roster or ProjectTeam', async () => {
    const guestHidden = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_guest')
    expect(guestHidden.status).toBe(404)

    prisma.projectTeam.findMany.mockResolvedValue([{ teamId: 'team_guest' }])
    canEditTeamIssue.mockResolvedValue(true)
    const guestGranted = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_guest')
    expect(guestGranted.status).toBe(200)
  })

  it('denies unscoped legacy Projects when projects_issue_team_required is on', async () => {
    resolveTeamFlags.mockResolvedValue(new Set(['projects_issue_team_required']))
    prisma.projectTeam.count.mockResolvedValue(0)
    const response = await request('/org_1/projects/alpha/docs/pages', 'GET', 'usr_1')
    expect(response.status).toBe(404)
  })

  it('lists only readable and writable Projects on organization-level Docs/glossary routes', async () => {
    prisma.project.findMany.mockResolvedValue([
      { id: 'prj_readonly', tenantId: 'tenant_1', visibility: 'organization' },
      { id: 'prj_editable', tenantId: 'tenant_1', visibility: 'organization' },
      { id: 'prj_hidden', tenantId: 'tenant_1', visibility: 'private' },
    ])
    prisma.projectTeam.findMany.mockResolvedValue([
      { projectId: 'prj_readonly', teamId: 'team_ro' },
      { projectId: 'prj_editable', teamId: 'team_rw' },
    ])
    canReadTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) =>
        teamId === 'team_ro' || teamId === 'team_rw'
    )
    canEditTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_rw'
    )

    const response = await request('/org_1/glossary-terms', 'POST', 'usr_1')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      readable: ['prj_readonly', 'prj_editable'],
      editable: ['prj_editable'],
    })

    const adminRes = await request('/org_1/docs/system-map', 'GET', 'usr_admin')
    expect(await adminRes.json()).toEqual({ readable: 'unrestricted' })
  })
})

async function request(path: string, method = 'GET', userId?: string) {
  const server = app().listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    return await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: userId ? { 'x-test-user': userId } : {},
    })
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

describe('reference reads across projects (Phase 13)', () => {
  const launcher = {
    kind: 'person' as const,
    userId: 'usr_launcher',
    executionId: null,
    delegatedProjectId: null,
  }
  const worker = {
    kind: 'agent' as const,
    userId: null,
    executionId: 'exe_1',
    delegatedProjectId: 'prj_run',
    launcher,
  }

  it('reads another project with the launcher access, never a write', async () => {
    const { launcherReader } = await import('../docs-team-authorization.js')
    expect(launcherReader(worker, 'prj_billing', 'read')).toEqual({
      ...worker,
      reachesLauncherProjects: true,
    })
    expect(launcherReader(worker, 'prj_billing', 'write')).toBe(worker)
    expect(launcherReader(worker, 'prj_run', 'read')).toBe(worker)
  })

  it('keeps a worker without a live launcher on its Run project', async () => {
    const { launcherReader } = await import('../docs-team-authorization.js')
    const orphan = { ...worker, launcher: null }
    expect(launcherReader(orphan, 'prj_billing', 'read')).toBe(orphan)
    const denied = { ...worker, launcher: { ...launcher, denied: true } }
    expect(launcherReader(denied, 'prj_billing', 'read')).toBe(denied)
  })
})
