import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  flags: vi.fn(),
  tenant: vi.fn(),
  people: vi.fn(),
  principal: vi.fn(),
  readableTeams: vi.fn(),
  canRead: vi.fn(),
  canEdit: vi.fn(),
  canComment: vi.fn(),
  canCreate: vi.fn(),
  canMove: vi.fn(),
  issue: vi.fn(),
  project: vi.fn(),
  executionFindFirst: vi.fn(),
  projectFindFirst: vi.fn(),
  projectFindMany: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  projectMemberFindMany: vi.fn(),
  projectTeamFindFirst: vi.fn(),
  projectTeamFindMany: vi.fn(),
}))

vi.mock('../../../platform/team-identity.js', () => ({
  resolveTeamFlags: mocks.flags,
  loadCoreTeamPeople: mocks.people,
  teamPrincipal: mocks.principal,
  coreTeamGet: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    execution: { findFirst: mocks.executionFindFirst },
    project: {
      findFirst: mocks.projectFindFirst,
      findMany: mocks.projectFindMany,
    },
    projectMember: {
      findFirst: mocks.projectMemberFindFirst,
      findMany: mocks.projectMemberFindMany,
    },
    projectTeam: {
      findFirst: mocks.projectTeamFindFirst,
      findMany: mocks.projectTeamFindMany,
    },
  },
}))
vi.mock('../../teams/index.js', () => ({
  listReadableTeamIds: mocks.readableTeams,
  canReadTeamIssue: mocks.canRead,
  canEditTeamIssue: mocks.canEdit,
  canCommentTeamIssue: mocks.canComment,
  canCreateIssueForTeam: mocks.canCreate,
  canMoveTeamIssue: mocks.canMove,
  TeamOperationError: class TeamOperationError extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))
vi.mock('../issues.service.js', () => ({ resolveIssue: mocks.issue }))

const { issueTeamAuthorization } =
  await import('../issue-team-authorization.js')
const { errorHandler } = await import('../../../http/error-handler.js')

const person = {
  membershipId: 'm1',
  userId: 'u1',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['issues.view'],
}

function appFor(operatorRead = false) {
  const app = express()
  app.use(express.json())
  app.use((req, res, next) => {
    if (operatorRead) {
      res.locals.projectsAuth = { userId: null, role: 'operator-read' }
    } else {
      res.locals.session = {
        userId: 'u1',
        organizationId: 'org1',
        permissions: [],
        modules: [],
      }
    }
    next()
  })
  app.get(
    '/v1/organizations/:organizationId/issues',
    issueTeamAuthorization(),
    (_req, res) => res.json(res.locals.issueTeamAccess ?? {})
  )
  app.get(
    '/v1/organizations/:organizationId/issues/:issueRef',
    issueTeamAuthorization(),
    (_req, res) => res.json({ visible: true })
  )
  const router = express.Router({ mergeParams: true })
  router.post('/', issueTeamAuthorization(), (_req, res) =>
    res.status(201).json({ created: true, selection: res.locals.issueSelectionAuthorization })
  )
  router.post('/check', issueTeamAuthorization(), (_req, res) =>
    res.json({ valid: true })
  )
  router.post(
    '/:issueRef/dependencies',
    issueTeamAuthorization(),
    (_req, res) => res.status(201).json({ created: true })
  )
  app.use('/v1/organizations/:organizationId/issues', router)
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.flags.mockResolvedValue(new Set())
  mocks.tenant.mockResolvedValue({ id: 'tenant1' })
  mocks.people.mockResolvedValue([person])
  mocks.principal.mockReturnValue({
    kind: 'human',
    tenantId: 'tenant1',
    membershipId: 'm1',
    activeMembership: true,
    activeAppAssignment: true,
    memberType: 'member',
    permissions: ['issues.view'],
  })
  mocks.readableTeams.mockResolvedValue(['team-readable'])
  mocks.canRead.mockResolvedValue(true)
  mocks.canEdit.mockResolvedValue(true)
  mocks.canComment.mockResolvedValue(true)
  mocks.canCreate.mockResolvedValue(true)
  mocks.canMove.mockResolvedValue(true)
  mocks.issue.mockResolvedValue({
    id: 'issue1',
    projectId: 'prj1',
    teamId: 'team-readable',
  })
  mocks.project.mockResolvedValue({ id: 'prj1', key: 'PRJ' })
  mocks.projectFindFirst.mockResolvedValue({
    id: 'prj1',
    tenantId: 'tenant1',
    visibility: 'organization',
  })
  mocks.projectFindMany.mockResolvedValue([
    { id: 'prj1', tenantId: 'tenant1', visibility: 'organization' },
    { id: 'prj_priv', tenantId: 'tenant1', visibility: 'private' },
  ])
  mocks.projectMemberFindFirst.mockResolvedValue(null)
  mocks.projectMemberFindMany.mockResolvedValue([])
  mocks.projectTeamFindFirst.mockResolvedValue({ teamId: 'team-lead' })
  mocks.projectTeamFindMany.mockResolvedValue([])
})

describe('Issue unified project + Team authorization middleware', () => {
  it('inspects existing issue data without creating a customer membership for an operator', async () => {
    mocks.people.mockRejectedValue(
      new Error('Customer directory must not be consulted for inspection')
    )
    await request(appFor(true))
      .get('/v1/organizations/org1/issues/ISS-1')
      .expect(200)
    expect(mocks.people).not.toHaveBeenCalled()
    expect(mocks.principal).not.toHaveBeenCalled()
    expect(mocks.flags).not.toHaveBeenCalled()
  })

  it('does not trust a caller header claiming operator authority', async () => {
    mocks.canRead.mockResolvedValue(false)
    await request(appFor())
      .get('/v1/organizations/org1/issues/ISS-1')
      .set('x-projects-auth-role', 'operator-read')
      .expect(404)
  })

  it('resolves both readable Project and Team scope for list queries without needing a flag', async () => {
    const response = await request(appFor())
      .get('/v1/organizations/org1/issues')
      .expect(200)
    expect(response.body).toEqual({
      readableProjectIds: ['prj1'],
      readableTeamIds: ['team-readable'],
      allowUnassignedWorkspace: true,
      requireTeam: false,
    })
    expect(mocks.readableTeams).toHaveBeenCalledOnce()
  })

  it('hides an Issue in a private Project from non-members and blocks viewer writes with 403', async () => {
    mocks.issue.mockResolvedValue({
      id: 'issue_priv',
      projectId: 'prj_priv',
      teamId: null,
    })
    mocks.projectFindFirst.mockResolvedValue({
      id: 'prj_priv',
      tenantId: 'tenant1',
      visibility: 'private',
    })
    await request(appFor())
      .get('/v1/organizations/org1/issues/PRIV-1')
      .expect(404)

    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'viewer' })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: 'prj_priv', role: 'viewer' },
    ])
    await request(appFor())
      .get('/v1/organizations/org1/issues/PRIV-1')
      .expect(200)
    await request(appFor())
      .post('/v1/organizations/org1/issues')
      .send({ projectId: 'prj_priv', title: 'Viewer cannot create' })
      .expect(403)
  })

  it('returns not-found for an Issue owned by an unreadable Team', async () => {
    mocks.canRead.mockResolvedValue(false)
    await request(appFor())
      .get('/v1/organizations/org1/issues/SEC-4')
      .expect(404)
    expect(mocks.issue).toHaveBeenCalledWith('tenant1', 'SEC-4')
  })

  it('checks the lead Team when an Issue is created without a teamId', async () => {
    mocks.canCreate.mockResolvedValue(false)
    await request(appFor())
      .post('/v1/organizations/org1/issues')
      .send({ projectId: 'prj1', title: 'Untargeted' })
      .expect(404)
    expect(mocks.canCreate).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant1', membershipId: 'm1' }),
      'team-lead'
    )
  })

  // Express also routes `/CHECK/` to `/check`.
  it.each(['/check', '/CHECK/'])(
    'holds a check at %s to the Team access of a create',
    async (path) => {
      mocks.canCreate.mockResolvedValue(false)
      const response = await request(appFor())
        .post(`/v1/organizations/org1/issues${path}`)
        .send({ title: 'x', teamId: 'team_hidden' })
      expect(response.status).toBe(404)
    }
  )

  it('maps Team operation errors instead of failing with a 500', async () => {
    const { TeamOperationError } = await import('../../teams/index.js')
    mocks.canCreate.mockRejectedValue(
      new TeamOperationError('projects/team-not-found')
    )
    await request(appFor())
      .post('/v1/organizations/org1/issues')
      .send({ projectId: 'prj1', teamId: 'team_bogus' })
      .expect(404)
  })

  it('fails closed when the Core directory is unavailable', async () => {
    mocks.people.mockRejectedValue(new Error('Core unavailable'))
    await request(appFor()).get('/v1/organizations/org1/issues').expect(500)
  })

  it('passes service keys without an actor and delegated workers scoped to the project', async () => {
    mocks.people.mockRejectedValue(
      new Error(
        'Core directory must not be consulted for non-person credentials'
      )
    )
    mocks.executionFindFirst.mockResolvedValue({
      run: { projectId: 'prj1', createdByUserId: null },
    })
    const makeNonPersonApp = (role: 'service' | 'worker') => {
      const app = express()
      app.use((_req, res, next) => {
        res.locals.projectsAuth = { userId: null, role }
        if (role === 'worker') {
          res.locals.projectsDelegation = {
            executionId: 'agex_1',
            claims: { projectId: 'prj1' },
          }
        }
        next()
      })
      app.get(
        '/v1/organizations/:organizationId/issues/:issueRef',
        issueTeamAuthorization(),
        (_req, res) => res.json({ ok: true })
      )
      app.use(errorHandler)
      return app
    }

    await request(makeNonPersonApp('service'))
      .get('/v1/organizations/org1/issues/ISS-1')
      .expect(200)
    await request(makeNonPersonApp('worker'))
      .get('/v1/organizations/org1/issues/ISS-1')
      .expect(200)
    expect(mocks.executionFindFirst).toHaveBeenCalledExactlyOnceWith({
      where: { tenantId: 'tenant1', id: 'agex_1' },
      select: {
        run: { select: { projectId: true, createdByUserId: true } },
      },
    })
    expect(mocks.people).not.toHaveBeenCalled()

    mocks.issue.mockResolvedValueOnce({
      id: 'issue2',
      projectId: 'prj_other',
      teamId: null,
    })
    mocks.projectFindFirst.mockResolvedValueOnce({
      id: 'prj_other',
      tenantId: 'tenant1',
      visibility: 'organization',
    })
    await request(makeNonPersonApp('worker'))
      .get('/v1/organizations/org1/issues/OTHER-1')
      .expect(404)

    // Service key WITH x-actor-membership-id enforces project and Team checks.
    mocks.people.mockResolvedValue([person])
    mocks.canRead.mockResolvedValue(false)
    await request(makeNonPersonApp('service'))
      .get('/v1/organizations/org1/issues/ISS-1')
      .set('x-actor-membership-id', 'm1')
      .expect(404)
  })
})

describe('dependency endpoint writes', () => {
  it('requires both endpoints to be editable by the same verified team member', async () => {
    mocks.issue.mockImplementation(async (_tenant, ref) => ({
      id: ref,
      projectId: null,
      teamId: ref === 'iss_anchor' ? 'team_a' : 'team_b',
    }))
    mocks.canEdit.mockImplementation(async (_member, team) => team === 'team_a')
    await request(appFor())
      .post('/v1/organizations/org1/issues/iss_anchor/dependencies')
      .send({
        predecessorIssueId: 'iss_anchor',
        successorIssueId: 'iss_target',
      })
      .expect(404)
    expect(mocks.issue).toHaveBeenCalledWith('tenant1', 'iss_target')
    mocks.canEdit.mockResolvedValue(true)
    await request(appFor())
      .post('/v1/organizations/org1/issues/iss_anchor/dependencies')
      .send({
        predecessorIssueId: 'iss_anchor',
        successorIssueId: 'iss_target',
      })
      .expect(201)
    })
  })

describe('selected Issue authorization', () => {
  const input = { projectId: 'prj1', teamId: 'team-readable', selectionSource: { issueRef: 'ISS-1' } }
  it('attests the actual Issue and human after scoped write authorization', async () => {
    const response = await request(appFor()).post('/v1/organizations/org1/issues').send(input).expect(201)
    expect(response.body.selection).toEqual({ userId: 'u1', sourceId: 'issue1' })
  })
  it('conceals a source that the viewer cannot edit even if they can create new issues', async () => {
    mocks.canEdit.mockResolvedValue(false)
    await request(appFor()).post('/v1/organizations/org1/issues').send(input).expect(404)
    expect(mocks.canCreate).not.toHaveBeenCalled()
  })
})
