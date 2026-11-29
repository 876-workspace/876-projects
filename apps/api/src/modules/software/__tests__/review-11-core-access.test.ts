import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenantFindUnique: vi.fn(),
  projectFindMany: vi.fn(),
  projectFindFirst: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  projectMemberFindMany: vi.fn(),
  projectTeamFindFirst: vi.fn(),
  projectTeamFindMany: vi.fn(),
  projectRepositoryFindMany: vi.fn(),
  executionFindFirst: vi.fn(),
  decisionFindFirst: vi.fn(),
  briefFindFirst: vi.fn(),
  glossaryTermFindFirst: vi.fn(),
  glossaryTermFindMany: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  resolveTeamFlags: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  canCommentTeamIssue: vi.fn(),
  canCreateIssueForTeam: vi.fn(),
  canMoveTeamIssue: vi.fn(),
  listReadableTeamIds: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  resolveIssue: vi.fn(),
  localMembership: vi.fn(),
  localMemberships: vi.fn(),
  localModules: vi.fn(),
  verifyLocalSession: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    tenant: { findUnique: mocks.tenantFindUnique },
    project: {
      findMany: mocks.projectFindMany,
      findFirst: mocks.projectFindFirst,
    },
    projectMember: {
      findFirst: mocks.projectMemberFindFirst,
      findMany: mocks.projectMemberFindMany,
    },
    projectTeam: {
      findFirst: mocks.projectTeamFindFirst,
      findMany: mocks.projectTeamFindMany,
    },
    projectRepository: { findMany: mocks.projectRepositoryFindMany },
    execution: { findFirst: mocks.executionFindFirst },
    decision: { findFirst: mocks.decisionFindFirst },
    brief: { findFirst: mocks.briefFindFirst },
    glossaryTerm: {
      findFirst: mocks.glossaryTermFindFirst,
      findMany: mocks.glossaryTermFindMany,
    },
  },
}))

vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
  resolveTeamFlags: mocks.resolveTeamFlags,
}))

vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
  canCommentTeamIssue: mocks.canCommentTeamIssue,
  canCreateIssueForTeam: mocks.canCreateIssueForTeam,
  canMoveTeamIssue: mocks.canMoveTeamIssue,
  listReadableTeamIds: mocks.listReadableTeamIds,
  TeamOperationError: class extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../../issues/issues.service.js', () => ({
  resolveIssue: mocks.resolveIssue,
}))
vi.mock('../../issues/index.js', () => ({ resolveIssue: mocks.resolveIssue }))
vi.mock('../../../providers/identity/local.repository.js', () => ({
  localIdentityRepository: {
    membership: mocks.localMembership,
    memberships: mocks.localMemberships,
    modules: mocks.localModules,
  },
}))
vi.mock('../../../providers/identity/local-auth.js', () => ({
  verifyLocalSession: mocks.verifyLocalSession,
}))

const {
  actorFromRequest,
  attachOrganizationProjectScope,
  canReadSharedScope,
  canWriteSharedScope,
  evaluateProjectAccess,
  getAccessibleProjectScope,
  getRequestProjectAccessScope,
  projectListWhere,
  readableTeamIdsFor,
  resolveProjectActor,
} = await import('../project-access.js')
const { strongestRosterRole, validRosterRole } =
  await import('../../projects/project-roster.js')
const { issueTeamAuthorization } =
  await import('../../issues/issue-team-authorization.js')
const { guardDecision, guardDelegationBody } =
  await import('../../delivery/delivery.access.js')
const { canAccessRepository, getTerm, listTerms } =
  await import('../../glossary/glossary.service.js')
const { identityLocal } = await import('../../../providers/identity/local.js')

const TENANT = 'ten_1'
const ORG = 'org_1'
const PUB = { id: 'prj_pub', tenantId: TENANT, visibility: 'organization' }
const PRV = { id: 'prj_prv', tenantId: TENANT, visibility: 'private' }

const MEMBER = {
  membershipId: 'mem_member',
  userId: 'usr_member',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit', 'issues.view'],
}
const GUEST = {
  membershipId: 'mem_guest',
  userId: 'usr_guest',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'guest' as const,
  projectsAccess: true,
  permissions: ['projects.view'],
}
const INACTIVE = {
  membershipId: 'mem_inactive',
  userId: 'usr_inactive',
  organizationRole: 'staff',
  status: 'inactive',
  memberType: 'member' as const,
  projectsAccess: false,
  permissions: [],
}

function personActor(userId: string) {
  return {
    kind: 'person' as const,
    userId,
    executionId: null,
    delegatedProjectId: null,
    organizationId: ORG,
  }
}

function fakeReq(
  params: Record<string, string>,
  headers: Record<string, string> = {}
) {
  const lowered = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  )
  return {
    params,
    header(name: string) {
      return lowered[name.toLowerCase()]
    },
  } as unknown as express.Request
}

function fakeRes(locals: Record<string, unknown> = {}) {
  return { locals } as unknown as express.Response
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: TENANT, organizationId: ORG })
  mocks.tenantFindUnique.mockResolvedValue({ organizationId: ORG })
  mocks.loadCoreTeamPeople.mockResolvedValue([MEMBER, GUEST, INACTIVE])
  mocks.resolveTeamFlags.mockResolvedValue(new Set())
  mocks.projectFindMany.mockResolvedValue([PUB, PRV])
  mocks.projectFindFirst.mockImplementation(
    async ({ where }: { where: { id?: string } }) =>
      where?.id === PRV.id ? PRV : where?.id === PUB.id ? PUB : null
  )
  mocks.resolveProject.mockImplementation(async (_t: string, ref: string) =>
    ref === PRV.id
      ? { ...PRV, key: 'PRV' }
      : ref === PUB.id
        ? { ...PUB, key: 'PUB' }
        : null
  )
  mocks.projectMemberFindFirst.mockResolvedValue(null)
  mocks.projectMemberFindMany.mockResolvedValue([])
  mocks.projectTeamFindFirst.mockResolvedValue(null)
  mocks.projectTeamFindMany.mockResolvedValue([])
  mocks.projectRepositoryFindMany.mockResolvedValue([])
  mocks.executionFindFirst.mockResolvedValue(null)
  mocks.decisionFindFirst.mockResolvedValue(null)
  mocks.briefFindFirst.mockResolvedValue(null)
  mocks.glossaryTermFindFirst.mockResolvedValue(null)
  mocks.glossaryTermFindMany.mockResolvedValue([])
  mocks.canReadTeamIssue.mockResolvedValue(false)
  mocks.canEditTeamIssue.mockResolvedValue(false)
  mocks.canCommentTeamIssue.mockResolvedValue(false)
  mocks.canCreateIssueForTeam.mockResolvedValue(false)
  mocks.canMoveTeamIssue.mockResolvedValue(false)
  mocks.listReadableTeamIds.mockResolvedValue([])
})

describe('Review 11 core access regressions (Wave 1)', () => {
  it('lets a session without launcher headers work across the Run creator’s projects', async () => {
    const editableProject = { ...PRV, id: 'prj_editable' }
    mocks.projectFindMany.mockResolvedValue([PUB, PRV, editableProject])
    mocks.projectFindFirst.mockImplementation(
      async ({ where }) =>
        [PUB, PRV, editableProject].find(({ id }) => id === where.id) ?? null
    )
    const roster = [
      { projectId: PUB.id, role: 'viewer' },
      { projectId: editableProject.id, role: 'editor' },
    ]
    mocks.projectMemberFindMany.mockImplementation(async ({ where }) =>
      roster.filter(
        ({ projectId }) => !where.projectId || projectId === where.projectId
      )
    )
    mocks.executionFindFirst.mockResolvedValue({
      run: { projectId: PUB.id, createdByUserId: MEMBER.userId },
    })
    const issueProjects = new Map([
      ['PUB-1', PUB.id],
      ['EDIT-1', editableProject.id],
      ['PRV-1', PRV.id],
    ])
    mocks.resolveIssue.mockImplementation(async (_tenantId, ref) => ({
      id: ref,
      projectId: issueProjects.get(ref),
      teamId: null,
    }))

    const app = express()
    app.use((_req, res, next) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      next()
    })
    app.get(
      '/organizations/:organizationId/projects',
      attachOrganizationProjectScope(),
      (_req, res) => {
        const scope = getRequestProjectAccessScope(res)!
        res.json({
          readable: [...scope.readableIds],
          writable: [...scope.writableIds],
        })
      }
    )
    app.all(
      '/organizations/:organizationId/issues/:issueRef',
      issueTeamAuthorization(),
      (_req, res) => res.sendStatus(204)
    )

    const headers = {
      'x-876-agent-session': 'agex_on_pub',
    }
    const base = `/organizations/${ORG}`
    await request(app)
      .get(`${base}/projects`)
      .set(headers)
      .expect(200, {
        readable: [PUB.id, editableProject.id],
        writable: [editableProject.id],
      })
    await request(app).get(`${base}/issues/EDIT-1`).set(headers).expect(204)
    await request(app).patch(`${base}/issues/EDIT-1`).set(headers).expect(204)
    await request(app).patch(`${base}/issues/PUB-1`).set(headers).expect(403)
    await request(app).get(`${base}/issues/PRV-1`).set(headers).expect(404)
  })

  it('denies a session without launcher headers when the Run has no creator', async () => {
    mocks.executionFindFirst.mockResolvedValue({
      run: { projectId: PUB.id, createdByUserId: null },
    })
    const actor = await resolveProjectActor(
      fakeReq(
        { organizationId: ORG },
        { 'x-876-agent-session': 'agex_on_pub' }
      ),
      fakeRes({ projectsAuth: { userId: null, role: 'service' } }),
      TENANT
    )
    expect(actor.launcher?.denied).toBe(true)
    expect((await evaluateProjectAccess(PUB, actor, 'read')).allowed).toBe(
      false
    )
  })

  it('keeps the Run project fallback for a delegated credential', async () => {
    mocks.executionFindFirst.mockResolvedValue({
      run: { projectId: PUB.id, createdByUserId: MEMBER.userId },
    })
    const actor = await resolveProjectActor(
      fakeReq({ organizationId: ORG }),
      fakeRes({ projectsDelegation: { executionId: 'agex_worker' } }),
      TENANT
    )
    expect(actor.delegatedProjectId).toBe(PUB.id)
    expect((await evaluateProjectAccess(PUB, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRV, actor, 'read')).allowed).toBe(
      false
    )
  })

  it('B1: getAccessibleProjectScope respects launcher roster (does not escalate viewer to write, does not hide private roster project)', async () => {
    // Launcher is viewer on PUB and editor on PRV.
    const rosterRows = [
      { projectId: PUB.id, role: 'viewer' },
      { projectId: PRV.id, role: 'editor' },
    ]
    mocks.projectMemberFindMany.mockImplementation(
      async ({ where }: { where: { projectId?: string } }) =>
        rosterRows.filter(
          (row) => !where?.projectId || row.projectId === where.projectId
        )
    )

    const agent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_viewer_agent',
      delegatedProjectId: null,
      organizationId: ORG,
      launcher: personActor(MEMBER.userId),
    }

    const scope = await getAccessibleProjectScope(TENANT, agent)
    expect(scope.readableIds.has(PUB.id)).toBe(true)
    expect(scope.writableIds.has(PUB.id)).toBe(false)
    expect(scope.readableIds.has(PRV.id)).toBe(true)
    expect(scope.writableIds.has(PRV.id)).toBe(true)

    // Delegated agent on PUB launched by viewer must keep canWrite = false.
    const delegatedViewerAgent = {
      ...agent,
      delegatedProjectId: PUB.id,
    }
    const readDecision = await evaluateProjectAccess(
      PUB,
      delegatedViewerAgent,
      'read'
    )
    expect(readDecision.allowed).toBe(true)
    if (readDecision.allowed) expect(readDecision.canWrite).toBe(false)

    const delegatedScope = await getAccessibleProjectScope(
      TENANT,
      delegatedViewerAgent
    )
    expect(delegatedScope.readableIds.has(PUB.id)).toBe(true)
    expect(delegatedScope.writableIds.has(PUB.id)).toBe(false)
  })

  it('B2: mismatched-org session fails closed instead of service fallthrough; attested session beats operator-read; missing orgId resolves tenant or fails closed', async () => {
    const mismatchReq = fakeReq({ organizationId: ORG })
    const mismatchRes = fakeRes({
      session: {
        userId: MEMBER.userId,
        organizationId: 'org_other',
        membershipId: MEMBER.membershipId,
        organizationRole: 'staff',
        memberType: 'member',
        permissions: [],
        modules: [],
      },
    })
    const resolvedMismatch = await resolveProjectActor(
      mismatchReq,
      mismatchRes,
      TENANT
    )
    expect(resolvedMismatch.denied).toBe(true)
    expect(
      (await evaluateProjectAccess(PUB, resolvedMismatch, 'read')).allowed
    ).toBe(false)

    const syncMismatch = actorFromRequest(
      mismatchReq,
      fakeRes({ session: mismatchRes.locals.session })
    )
    expect(syncMismatch.denied).toBe(true)

    // Operator-read with an attested restricted human session must enforce the attested person, not unrestricted operatorRead.
    const opWithSessionReq = fakeReq({ organizationId: ORG })
    const opWithSessionRes = fakeRes({
      projectsAuth: { userId: null, role: 'operator-read' },
      session: {
        userId: GUEST.userId,
        organizationId: ORG,
        membershipId: GUEST.membershipId,
        organizationRole: 'staff',
        memberType: 'guest',
        permissions: ['projects.view'],
        modules: ['projects'],
      },
    })
    const opActor = await resolveProjectActor(
      opWithSessionReq,
      opWithSessionRes,
      TENANT
    )
    expect(opActor.operatorRead).not.toBe(true)
    expect((await evaluateProjectAccess(PUB, opActor, 'read')).allowed).toBe(
      false
    )

    // Missing organizationId with real tenant resolves guest from Core directory (does not default to member).
    const noOrgGuest = {
      kind: 'person' as const,
      userId: GUEST.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId: null,
    }
    expect((await evaluateProjectAccess(PUB, noOrgGuest, 'read')).allowed).toBe(
      false
    )
  })

  it('B3: unknown/revoked/empty roster role fails closed on private projects, and split migration rows resolve deterministically via findMany', async () => {
    const member = personActor(MEMBER.userId)
    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'revoked' })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PRV.id, role: 'revoked' },
    ])

    expect((await evaluateProjectAccess(PRV, member, 'read')).allowed).toBe(
      false
    )
    const revokedScope = await getAccessibleProjectScope(TENANT, member)
    expect(revokedScope.readableIds.has(PRV.id)).toBe(false)

    mocks.projectMemberFindFirst.mockResolvedValue({ role: null })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PRV.id, role: null },
    ])
    expect((await evaluateProjectAccess(PRV, member, 'read')).allowed).toBe(
      false
    )

    // Split migration rows: first row is viewer, second row is editor -> write must succeed deterministically.
    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'viewer' })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PRV.id, role: 'viewer' },
      { projectId: PRV.id, role: 'editor' },
    ])
    expect((await evaluateProjectAccess(PRV, member, 'write')).allowed).toBe(
      true
    )
  })

  it('B4a/b: canWriteSharedScope refuses guests (even with 0 projects or editor on only project) and guest/denied-launched agents', async () => {
    // 0-project org: guest must NEVER be allowed to write org-wide shared scope.
    mocks.projectFindMany.mockResolvedValue([])
    const guestZero = await canWriteSharedScope(
      TENANT,
      personActor(GUEST.userId)
    )
    expect(guestZero.ok).toBe(false)

    // 1-project org where guest is editor: still must NOT write shared org scope.
    mocks.projectFindMany.mockResolvedValue([PRV])
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PRV.id, role: 'editor' },
    ])
    const guestOne = await canWriteSharedScope(
      TENANT,
      personActor(GUEST.userId)
    )
    expect(guestOne.ok).toBe(false)

    // Agent launched by a guest must NOT write shared scope either.
    const guestAgent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_guest',
      delegatedProjectId: null,
      organizationId: ORG,
      launcher: personActor(GUEST.userId),
    }
    const agentSharedWrite = await canWriteSharedScope(TENANT, guestAgent)
    expect(agentSharedWrite.ok).toBe(false)
  })

  it('B4c: issue-team-authorization blocks denied users on team-only issues, guest/delegated moves to workspace scope, and non-delegated agent on unreadable private team', async () => {
    const makeApp = (
      setupLocals: (req: express.Request, res: express.Response) => void
    ) => {
      const app = express()
      app.use(express.json())
      app.use((req, res, next) => {
        setupLocals(req, res)
        next()
      })
      const router = express.Router({ mergeParams: true })
      router.post('/', issueTeamAuthorization(), (_req, res) =>
        res.status(201).json({ ok: true })
      )
      router.get('/:issueRef', issueTeamAuthorization(), (_req, res) =>
        res.json({ ok: true })
      )
      router.patch('/:issueRef', issueTeamAuthorization(), (_req, res) =>
        res.json({ ok: true })
      )
      app.use('/v1/organizations/:organizationId/issues', router)
      return app
    }

    // 1. Denied user (inactive) trying to read or create a team-only issue (projectId: null, teamId: team_1)
    mocks.resolveIssue.mockResolvedValue({
      id: 'iss_team',
      projectId: null,
      teamId: 'team_1',
    })
    const deniedApp = makeApp((_req, res) => {
      res.locals.session = {
        userId: INACTIVE.userId,
        organizationId: ORG,
        permissions: [],
        modules: [],
      }
    })
    expect(
      (await request(deniedApp).get(`/v1/organizations/${ORG}/issues/iss_team`))
        .status
    ).toBe(404)
    expect(
      (
        await request(deniedApp)
          .post(`/v1/organizations/${ORG}/issues`)
          .send({ teamId: 'team_1', title: 'Blocked' })
      ).status
    ).toBe(404)

    // 2. Guest with edit access on PRV attempting to move PRV issue to workspace scope (projectId: null)
    mocks.resolveIssue.mockResolvedValue({
      id: 'iss_prv',
      projectId: PRV.id,
      teamId: null,
    })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PRV.id, role: 'editor' },
    ])
    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'editor' })
    const guestApp = makeApp((_req, res) => {
      res.locals.session = {
        userId: GUEST.userId,
        organizationId: ORG,
        membershipId: GUEST.membershipId,
        organizationRole: 'staff',
        memberType: 'guest',
        permissions: ['issues.edit'],
        modules: ['issues'],
      }
    })
    expect(
      (
        await request(guestApp)
          .patch(`/v1/organizations/${ORG}/issues/iss_prv`)
          .send({ projectId: null })
      ).status
    ).toBe(404)

    // 3. Non-delegated agent launched by MEMBER reading a team-only issue in an unreadable private team
    mocks.resolveIssue.mockResolvedValue({
      id: 'iss_priv_team',
      projectId: null,
      teamId: 'team_private',
    })
    mocks.canReadTeamIssue.mockResolvedValue(false)
    const agentApp = makeApp((req, res) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      req.headers['x-issue-actor-type'] = 'agent'
      req.headers['x-actor-user-id'] = MEMBER.userId
    })
    expect(
      (
        await request(agentApp).get(
          `/v1/organizations/${ORG}/issues/iss_priv_team`
        )
      ).status
    ).toBe(404)
  })

  it('B4d & B11c: guardDecision hides shared decision from guest-launched agent; guardDelegationBody checks all referenced targets', async () => {
    // Guest-launched agent reading a shared Decision (projectId: null) -> must be 404.
    mocks.decisionFindFirst.mockResolvedValue({
      id: 'dec_shared',
      projectId: null,
      run: null,
      phase: null,
    })
    const app = express()
    app.use(express.json())
    app.use((req, res, next) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      if (req.header('x-test-mode') === 'guest-agent') {
        req.headers['x-issue-actor-type'] = 'agent'
        req.headers['x-actor-user-id'] = GUEST.userId
      } else {
        res.locals.session = {
          userId: MEMBER.userId,
          organizationId: ORG,
          membershipId: MEMBER.membershipId,
          organizationRole: 'staff',
          memberType: 'member',
          permissions: ['projects.edit'],
          modules: ['delivery'],
        }
      }
      next()
    })
    app.get(
      '/v1/organizations/:organizationId/delivery/decisions/:decisionId',
      guardDecision,
      (_req, res) => res.json({ ok: true })
    )
    app.post(
      '/v1/organizations/:organizationId/delivery/delegations',
      guardDelegationBody,
      (_req, res) => res.status(201).json({ ok: true })
    )

    const sharedDecisionRes = await request(app)
      .get(`/v1/organizations/${ORG}/delivery/decisions/dec_shared`)
      .set('x-test-mode', 'guest-agent')
    expect(sharedDecisionRes.status).toBe(404)

    // Delegation body mixing public briefId + private issue -> must check private issue and return 404.
    mocks.briefFindFirst.mockResolvedValue({
      run: { projectId: PUB.id },
      phase: null,
    })
    mocks.resolveIssue.mockResolvedValue({
      id: 'iss_prv',
      projectId: PRV.id,
      teamId: null,
    })
    const mixedDelegationRes = await request(app)
      .post(`/v1/organizations/${ORG}/delivery/delegations`)
      .send({ briefId: 'brf_pub', issue: 'PRV-1' })
    expect(mixedDelegationRes.status).toBe(404)
  })

  it('S1: local identity provider maps unknown memberType to unknown (never member)', async () => {
    mocks.verifyLocalSession.mockResolvedValue({
      userId: 'usr_u',
      organizationId: ORG,
    })
    mocks.localMembership.mockResolvedValue({
      id: 'mem_u',
      userId: 'usr_u',
      role: 'staff',
      memberType: 'external_contractor',
      active: true,
      permissions: ['projects.view'],
      user: { active: true },
      organization: { active: true },
    })
    mocks.localModules.mockResolvedValue([{ key: 'projects' }])
    mocks.localMemberships.mockResolvedValue([
      {
        id: 'mem_u',
        userId: 'usr_u',
        role: 'staff',
        memberType: 'external_contractor',
        active: true,
        permissions: ['projects.view'],
        user: { active: true },
        organization: { active: true },
      },
    ])

    const access = await identityLocal.resolveSessionAccess({
      token: 'tok',
      userId: 'usr_u',
      organizationId: ORG,
    })
    expect(access.status).toBe('ok')
    if (access.status === 'ok') {
      expect(access.access.memberType).toBe('unknown')
    }
    const people = await identityLocal.loadCoreTeamPeople(ORG)
    expect(people[0]?.memberType).toBe('unknown')
  })

  it('S5: glossary enforces live launcher revocation on delegated agents and checks membership/denied in canAccessRepository', async () => {
    const revokedDelegatedAgent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_revoked',
      delegatedProjectId: PRV.id,
      organizationId: ORG,
      launcher: {
        kind: 'service' as const,
        userId: null,
        attestedUserId: INACTIVE.userId,
        executionId: null,
        delegatedProjectId: null,
        organizationId: ORG,
        denied: true,
      },
    }
    mocks.glossaryTermFindFirst.mockResolvedValue({
      id: 'term_prv',
      tenantId: TENANT,
      projectId: PRV.id,
      term: 'Secret',
      definition: 'Hidden',
      context: '',
      avoid: [],
      status: 'agreed',
      knowledgeSourceId: null,
      knowledgeSource: null,
      createdAt: 1n,
      updatedAt: 1n,
    })

    const termRes = await getTerm(revokedDelegatedAgent, ORG, 'term_prv')
    expect(termRes.error).not.toBeNull()
    expect(termRes.error?.httpStatus).toBe(404)

    mocks.glossaryTermFindMany.mockResolvedValue([])
    await listTerms(revokedDelegatedAgent, ORG, {})
    const whereArg = mocks.glossaryTermFindMany.mock.calls[0]?.[0]?.where
    expect(JSON.stringify(whereArg)).not.toContain(`"projectId":"${PRV.id}"`)

    // canAccessRepository must NOT bypass when service actor has membershipId or denied: true.
    mocks.projectRepositoryFindMany.mockResolvedValue([
      { projectId: PRV.id, project: PRV },
    ])
    const deniedSvc = await canAccessRepository(
      TENANT,
      'repo_1',
      {
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
        organizationId: ORG,
        denied: true,
      },
      'read'
    )
    expect(deniedSvc.ok).toBe(false)

    const memSvc = await canAccessRepository(
      TENANT,
      'repo_1',
      {
        kind: 'service',
        userId: null,
        membershipId: MEMBER.membershipId,
        memberType: 'member',
        executionId: null,
        delegatedProjectId: null,
        organizationId: ORG,
      },
      'read'
    )
    expect(memSvc.ok).toBe(false)
  })

  it('S9: agent sending foreign-tenant or unknown x-876-agent-session with no launcher fails closed', async () => {
    // The execution exists only in another tenant.
    mocks.executionFindFirst.mockImplementation(
      async ({ where }: { where: { tenantId?: string } }) =>
        where?.tenantId === 'ten_other'
          ? { run: { projectId: 'prj_other', createdByUserId: 'usr_other' } }
          : null
    )
    const req = fakeReq(
      { organizationId: ORG },
      { 'x-876-agent-session': 'agex_from_other_org' }
    )
    const res = fakeRes({ projectsAuth: { userId: null, role: 'service' } })
    const actor = await resolveProjectActor(req, res, TENANT)
    expect((await evaluateProjectAccess(PUB, actor, 'read')).allowed).toBe(
      false
    )

    // Unknown explicit x-876-agent-session with no launcher also fails closed.
    mocks.executionFindFirst.mockResolvedValue(null)
    const unknownReq = fakeReq(
      { organizationId: ORG },
      { 'x-876-agent-session': 'agex_nonexistent' }
    )
    const unknownActor = await resolveProjectActor(
      unknownReq,
      fakeRes({ projectsAuth: { userId: null, role: 'service' } }),
      TENANT
    )
    expect(
      (await evaluateProjectAccess(PUB, unknownActor, 'read')).allowed
    ).toBe(false)
  })
})

describe('Review 11 fixes (second review)', () => {
  it('B-1: shared records are readable only by plain services and resolved active members', () => {
    expect(canReadSharedScope(null)).toBe(false)
    expect(canReadSharedScope(undefined)).toBe(false)
    const service = {
      kind: 'service' as const,
      userId: null,
      executionId: null,
      delegatedProjectId: null,
    }
    expect(canReadSharedScope(service)).toBe(true)
    expect(canReadSharedScope({ ...service, operatorRead: true })).toBe(true)
    // A person whose directory identity was never resolved is not a member.
    expect(canReadSharedScope(personActor(MEMBER.userId))).toBe(false)
    expect(
      canReadSharedScope({
        ...personActor(MEMBER.userId),
        memberType: 'member',
      })
    ).toBe(true)
    expect(
      canReadSharedScope({ ...personActor(GUEST.userId), memberType: 'guest' })
    ).toBe(false)
    const agent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_1',
      delegatedProjectId: null,
    }
    expect(canReadSharedScope(agent)).toBe(false)
    expect(
      canReadSharedScope({
        ...agent,
        launcher: { ...personActor(MEMBER.userId), memberType: 'member' },
      })
    ).toBe(true)
  })

  it('B-2: an agent with no launcher cannot write shared records, even with only organization projects', async () => {
    mocks.projectFindMany.mockResolvedValue([PUB])
    const shared = await canWriteSharedScope(TENANT, {
      kind: 'agent',
      userId: null,
      executionId: 'agex_no_launcher',
      delegatedProjectId: null,
      organizationId: ORG,
    })
    expect(shared.ok).toBe(false)
  })

  it('B-3: a service actor naming an unknown user is resolved through the directory and fails closed', async () => {
    const decision = await evaluateProjectAccess(PUB, {
      kind: 'service',
      userId: 'usr_not_in_directory',
      executionId: null,
      delegatedProjectId: null,
      organizationId: ORG,
    })
    expect(decision.allowed).toBe(false)
  })

  it('B-4: an explicit x-876-agent-session not in this tenant fails closed even with launcher headers', async () => {
    mocks.executionFindFirst.mockResolvedValue(null)
    const req = fakeReq(
      { organizationId: ORG },
      {
        'x-876-agent-session': 'agex_elsewhere',
        'x-actor-user-id': MEMBER.userId,
      }
    )
    const actor = await resolveProjectActor(
      req,
      fakeRes({ projectsAuth: { userId: null, role: 'service' } }),
      TENANT
    )
    expect(mocks.executionFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, id: 'agex_elsewhere' },
      })
    )
    expect(actor.launcher?.denied).toBe(true)
    expect((await evaluateProjectAccess(PUB, actor, 'read')).allowed).toBe(
      false
    )
  })

  it('S-1: a person with no organization and no tenant row is denied, never a member', async () => {
    mocks.tenantFindUnique.mockResolvedValue(null)
    const decision = await evaluateProjectAccess(PUB, {
      kind: 'person',
      userId: MEMBER.userId,
      executionId: null,
      delegatedProjectId: null,
    })
    expect(decision.allowed).toBe(false)
  })

  it('S-1: roster access reads one findMany for the project and takes the strongest valid role', async () => {
    mocks.projectMemberFindMany.mockResolvedValue([
      { role: 'viewer' },
      { role: 'editor' },
      { role: 'owner' },
    ])
    const decision = await evaluateProjectAccess(
      PRV,
      { ...personActor(GUEST.userId) },
      'write'
    )
    expect(decision.allowed).toBe(true)
    expect(mocks.projectMemberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId: PRV.id }),
      })
    )
    expect(mocks.projectMemberFindFirst).not.toHaveBeenCalled()
  })

  it('S-2: roster roles rank by PROJECT_ROSTER_ROLES order', () => {
    expect(strongestRosterRole(['viewer', 'member', 'editor'])).toBe('editor')
    expect(strongestRosterRole(['lead', 'editor'])).toBe('lead')
    expect(strongestRosterRole(['owner', null, undefined])).toBeNull()
    expect(validRosterRole('admin')).toBeNull()
  })

  it('B-5: a non-admin with no Team principal reads no team-only rows', async () => {
    expect(
      await readableTeamIdsFor({
        ...personActor(MEMBER.userId),
        memberType: 'member',
        teamPrincipal: null,
      })
    ).toEqual([])
    expect(
      await readableTeamIdsFor({
        ...personActor(MEMBER.userId),
        memberType: 'member',
        isAdmin: true,
      })
    ).toBeUndefined()
    expect(
      await readableTeamIdsFor({
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
      })
    ).toBeUndefined()
  })

  it('S-4: list scopes filter in the query', () => {
    expect(projectListWhere(undefined)).toEqual({})
    expect(
      projectListWhere({ readableProjectIds: [PUB.id], allowShared: false })
    ).toEqual({ AND: [{ OR: [{ projectId: { in: [PUB.id] } }] }] })
    expect(
      projectListWhere({ readableProjectIds: [], allowShared: true })
    ).toEqual({
      AND: [{ OR: [{ projectId: { in: [] } }, { projectId: null }] }],
    })
  })
})
