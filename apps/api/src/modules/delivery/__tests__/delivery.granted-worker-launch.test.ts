import type { Request, RequestHandler, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A headless `eight76 run --grant` worker, end to end inside the API: the
 * token the local daemon requests, the worker authorizer, then the project
 * guards the Goal and Issue routes run after it.
 */
const mocks = vi.hoisted(() => ({
  tokens: new Map<string, Record<string, unknown>>(),
  accessRequests: [] as Record<string, unknown>[],
  loadCoreTeamPeople: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  canCreateIssueForTeam: vi.fn(),
  listReadableTeamIds: vi.fn(),
  resolveIssue: vi.fn(),
  retrieveIssue: vi.fn(),
  runCreator: 'usr_launcher' as string | null,
  /** The launcher's own live credentials; none for a person's session. */
  parentGrants: [] as Record<string, unknown>[],
}))

const PROJECTS = [
  { id: 'prj_run', key: 'INV', tenantId: 'ten', visibility: 'organization' },
  { id: 'prj_other', key: 'CON', tenantId: 'ten', visibility: 'organization' },
  { id: 'prj_view', key: 'VIEW', tenantId: 'ten', visibility: 'private' },
  { id: 'prj_secret', key: 'SEC', tenantId: 'ten', visibility: 'private' },
]
const LAUNCHER = {
  membershipId: 'mem_launcher',
  userId: 'usr_launcher',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit'],
}
const ISSUES: Record<
  string,
  { id: string; identifier?: string; projectId: string; teamId: string | null }
> = {
  iss_assigned: {
    id: 'iss_assigned',
    identifier: 'INV-1',
    projectId: 'prj_run',
    teamId: null,
  },
  iss_run: { id: 'iss_run', projectId: 'prj_run', teamId: null },
  iss_other: { id: 'iss_other', projectId: 'prj_other', teamId: null },
  iss_team: { id: 'iss_team', projectId: 'prj_other', teamId: 'team_closed' },
  iss_view: { id: 'iss_view', projectId: 'prj_view', teamId: null },
  iss_secret: { id: 'iss_secret', projectId: 'prj_secret', teamId: null },
}

const rosterFor = (projectId: string) =>
  projectId === 'prj_view' ? [{ projectId, role: 'viewer' }] : []

vi.mock('../../../db/index.js', () => ({
  prisma: {
    project: {
      findMany: async () => PROJECTS,
      findFirst: async ({ where }: { where: { id: string } }) =>
        PROJECTS.find((project) => project.id === where.id) ?? null,
    },
    projectMember: {
      findMany: async ({ where }: { where: { projectId?: string } }) =>
        where.projectId ? rosterFor(where.projectId) : rosterFor('prj_view'),
    },
    projectTeam: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    execution: {
      findFirst: async () => ({
        personUserId: mocks.runCreator,
        run: { projectId: 'prj_run' },
      }),
    },
  },
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
  resolveTeamFlags: async () => new Set(),
  teamPrincipal: (tenantId: string, person: { membershipId: string }) => ({
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
  }),
}))
vi.mock('../../teams/index.js', () => ({
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
  canCommentTeamIssue: mocks.canEditTeamIssue,
  canCreateIssueForTeam: mocks.canCreateIssueForTeam,
  canMoveTeamIssue: vi.fn(),
  listReadableTeamIds: mocks.listReadableTeamIds,
  TeamOperationError: class extends Error {},
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten' }),
}))
vi.mock('../../projects/index.js', () => {
  const find = (ref: string) =>
    PROJECTS.find((project) => project.id === ref || project.key === ref) ??
    null
  return {
    resolveProject: async (_tenant: string, ref: string) => find(ref),
    retrieve: async (_org: string, ref: string) => {
      const project = find(ref)
      return project
        ? { data: project, error: null }
        : { data: null, error: { code: 'projects/project-not-found' } }
    },
  }
})
vi.mock('../../issues/issues.service.js', () => ({
  resolveIssue: mocks.resolveIssue,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.retrieveIssue }))
vi.mock('../delivery.repository.js', () => ({
  retrieveExecution: async (_tenant: string, id: string) =>
    id === 'exec_parent'
      ? {
          id,
          runId: 'run_parent',
          role: 'orchestrator',
          status: 'running',
          parentExecutionId: null,
          briefId: null,
        }
      : {
          id,
          runId: 'run',
          role:
            id === 'exec_orchestrator'
              ? 'orchestrator'
              : id === 'exec_documenter'
                ? 'documenter'
                : 'implementer',
          status: 'running',
          parentExecutionId: 'exec_parent',
          assignedIssueId: 'iss_assigned',
          briefId: null,
          personUserId: mocks.runCreator,
        },
  listLiveDelegationTokensByExecution: async () => mocks.parentGrants,
  listBriefPhaseIssueIds: async () => [],
  retrieveBrief: async () => null,
  createDelegationToken: async (row: Record<string, unknown>) => {
    mocks.tokens.set(row.tokenHash as string, { ...row, revokedAt: null })
    return row
  },
  retrieveDelegationGrant: async (_tenant: string, hash: string) => {
    const token = mocks.tokens.get(hash)
    return token
      ? {
          token,
          execution: {
            status: 'running',
            parentExecutionId: 'exec_parent',
            briefId: null,
            role:
              token.executionId === 'exec_documenter'
                ? 'documenter'
                : 'implementer',
          },
          personUserId: mocks.runCreator,
        }
      : null
  },
  retrieveExecutionWithContext: async () => null,
  createAccessRequest: async (row: Record<string, unknown>) => {
    mocks.accessRequests.push(row)
    return { id: row.id, status: 'pending' }
  },
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'ten' }, error: null }),
  resolveRun: async () => ({
    data: {
      id: 'run',
      projectId: 'prj_run',
      issueId: 'iss_assigned',
      createdByUserId: mocks.runCreator,
    },
    error: null,
  }),
}))
vi.mock('../delivery.event-write.js', () => ({
  recordDeliveryEvent: vi.fn(),
}))
vi.mock('../delivery.notice-service.js', () => ({
  produceChildQuestionNotice: vi.fn(),
}))
vi.mock('../delivery.execution-service.js', () => ({
  hasBriefAttemptInRun: vi.fn(),
  hasBriefAttemptByOtherExecution: vi.fn(),
  hasLiveProcess: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
}))
vi.mock('../../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
vi.mock('../../run-tasks/index.js', () => ({ listRunTasks: vi.fn() }))
vi.mock('../delivery.plan-service.js', () => ({
  phaseIsInProject: vi.fn(),
  retrieveBrief: vi.fn(),
  retrieveStep: vi.fn(),
}))
vi.mock('../delivery.report-service.js', () => ({
  listReportsByExecution: vi.fn(),
  retrieveExecutionReport: vi.fn(),
}))
vi.mock('../delivery.commands-service.js', () => ({
  retrieveDaemonCommand: vi.fn(),
}))

const { issueDelegationToken, verifyDelegationToken } =
  await import('../delivery.delegation-service.js')
const { authorizeWorkerRequest } =
  await import('../delivery.worker-authorization.js')
const { createAccessRequest } = await import('../delivery.access-service.js')
const { requireProjectAccessVia, resolveProjectActor } =
  await import('../../software/project-access.js')
const { issueTeamAuthorization } =
  await import('../../issues/issue-team-authorization.js')

/** The `--grant` list of the reported launch. */
const GRANTS = [
  'issue.update',
  'issue.transition',
  'issue.create',
  'goal.manage',
  'issue.comment.write',
]

/** Issues the token exactly as the daemon does for a managed launch. */
async function launch(
  options: { grants?: string[]; executionId?: string } = {}
) {
  const issued = await issueDelegationToken(
    'org',
    options.executionId ?? 'exec_worker',
    {
      ttlSeconds: 600,
      createdByExecutionId: 'exec_parent',
      ...(options.grants ? { additionalCapabilities: options.grants } : {}),
    }
  )
  if (issued.error) throw new Error(issued.error.code)
  return issued.data.token
}

type Call = {
  method: string
  route: string
  baseUrl?: string
  path?: string
  params?: Record<string, string>
  body?: Record<string, unknown>
  query?: Record<string, unknown>
  guard?: RequestHandler
}

/** Authorizer first, then the route guard, with the claims the key check sets. */
async function send(
  token: string,
  call: Call
): Promise<{
  permitted: boolean
  passed: boolean
  locals: Record<string, unknown>
}> {
  const permitted = await authorizeWorkerRequest({
    organizationId: 'org',
    token,
    method: call.method,
    route: call.route,
    params: call.params ?? {},
    query: call.query,
    body: call.body ?? {},
  })
  if (!permitted) return { permitted, passed: false, locals: {} }
  if (!call.guard) return { permitted, passed: true, locals: {} }
  const claims = await verifyDelegationToken('org', token)
  const locals: Record<string, unknown> = {
    projectsAuth: { userId: null, role: 'worker' },
    projectsDelegation: {
      executionId: claims.data!.executionId,
      claims: claims.data,
    },
  }
  let passed = false
  const res = {
    locals,
    status: () => res,
    json: () => res,
  } as unknown as Response
  const req = {
    method: call.method,
    baseUrl: call.baseUrl ?? '',
    path: call.path ?? '/',
    params: { organizationId: 'org', ...call.params },
    body: call.body ?? {},
    header: () => undefined,
  } as unknown as Request
  await call.guard(req, res, (error?: unknown) => {
    if (error) throw error
    passed = true
  })
  return { permitted, passed, locals }
}

const goalProjects: Record<string, string> = {
  gol_run: 'prj_run',
  gol_other: 'prj_other',
  gol_view: 'prj_view',
  gol_secret: 'prj_secret',
}
const goalGuard = requireProjectAccessVia(
  async (req) => goalProjects[String(req.params.id)] ?? null
)
const renameGoal = (token: string, id: string) =>
  send(token, {
    method: 'PATCH',
    route: '/goals/:id',
    params: { id },
    body: { name: 'New name' },
    guard: goalGuard,
  })
const renameIssue = (token: string, issueRef: string) =>
  send(token, {
    method: 'PATCH',
    route: '/issues/:issueRef',
    baseUrl: '/v1/organizations/org/issues',
    params: { issueRef },
    body: { title: 'New title' },
    guard: issueTeamAuthorization(),
  })
const createIssue = (token: string, body: Record<string, unknown>) =>
  send(token, {
    method: 'POST',
    route: '/issues',
    baseUrl: '/v1/organizations/org/issues',
    body: { title: 'New', ...body },
    guard: issueTeamAuthorization(),
  })
const createGoal = (token: string, body: Record<string, unknown>) =>
  send(token, {
    method: 'POST',
    route: '/goals',
    body: { key: 'new', name: 'New', ...body },
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tokens.clear()
  mocks.accessRequests.length = 0
  mocks.runCreator = 'usr_launcher'
  mocks.parentGrants = []
  mocks.loadCoreTeamPeople.mockResolvedValue([LAUNCHER])
  mocks.canReadTeamIssue.mockResolvedValue(false)
  mocks.canEditTeamIssue.mockResolvedValue(false)
  mocks.canCreateIssueForTeam.mockResolvedValue(false)
  mocks.listReadableTeamIds.mockResolvedValue([])
  mocks.resolveIssue.mockImplementation(
    async (_tenant: string, ref: string) => ISSUES[ref] ?? null
  )
  mocks.retrieveIssue.mockImplementation(async (_org: string, ref: string) =>
    ISSUES[ref]
      ? { data: { ...ISSUES[ref], parentIssueId: null }, error: null }
      : { data: null, error: { code: 'projects/issue-not-found' } }
  )
})

describe('headless worker launched with --grant', () => {
  it('renames Goals and Issues in the Run project and another the launcher can write', async () => {
    const token = await launch({ grants: GRANTS })
    for (const id of ['gol_run', 'gol_other'])
      expect(await renameGoal(token, id)).toMatchObject({ passed: true })
    for (const ref of ['iss_run', 'iss_other'])
      expect(await renameIssue(token, ref)).toMatchObject({ passed: true })
    expect(await createIssue(token, { projectId: 'prj_other' })).toMatchObject({
      passed: true,
    })
  })

  it('lists Issues from every project the launcher can read', async () => {
    const token = await launch({ grants: GRANTS })
    const result = await send(token, {
      method: 'GET',
      route: '/issues',
      baseUrl: '/v1/organizations/org/issues',
      guard: issueTeamAuthorization(),
    })
    const scope = result.locals.issueTeamAccess as {
      readableProjectIds: string[]
      allowUnassignedWorkspace: boolean
    }
    expect(scope.readableProjectIds.sort()).toEqual([
      'prj_other',
      'prj_run',
      'prj_view',
    ])
    expect(scope.allowUnassignedWorkspace).toBe(false)
  })

  it('refuses writes the launcher does not hold', async () => {
    const token = await launch({ grants: GRANTS })
    for (const id of ['gol_view', 'gol_secret'])
      expect(await renameGoal(token, id)).toMatchObject({ passed: false })
    for (const ref of ['iss_view', 'iss_secret'])
      expect(await renameIssue(token, ref)).toMatchObject({
        permitted: false,
      })
    for (const projectId of ['prj_view', 'prj_secret'])
      expect(await createIssue(token, { projectId })).toMatchObject({
        passed: false,
      })
  })

  it('applies the launcher Team access in another project', async () => {
    const token = await launch({ grants: GRANTS })
    expect(await renameIssue(token, 'iss_team')).toMatchObject({
      passed: false,
    })
    expect(
      await createIssue(token, {
        projectId: 'prj_other',
        teamId: 'team_closed',
      })
    ).toMatchObject({ passed: false })
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockResolvedValue(true)
    mocks.canCreateIssueForTeam.mockResolvedValue(true)
    expect(await renameIssue(token, 'iss_team')).toMatchObject({
      passed: true,
    })
    expect(
      await createIssue(token, {
        projectId: 'prj_other',
        teamId: 'team_closed',
      })
    ).toMatchObject({ passed: true })
  })

  it('never reaches shared organization scope', async () => {
    const token = await launch({ grants: GRANTS })
    const claims = await verifyDelegationToken('org', token)
    const actor = await resolveProjectActor(
      { params: { organizationId: 'org' }, header: () => undefined } as never,
      {
        locals: {
          projectsDelegation: {
            executionId: 'exec_worker',
            claims: claims.data,
          },
        },
      } as never
    )
    expect(actor.delegatedProjectId).toBe('prj_run')
    expect(await createIssue(token, {})).toMatchObject({ passed: false })
  })

  it('is refused everywhere once the launcher loses Projects access', async () => {
    const token = await launch({ grants: GRANTS })
    mocks.loadCoreTeamPeople.mockResolvedValue([
      { ...LAUNCHER, projectsAccess: false },
    ])
    expect(await renameGoal(token, 'gol_run')).toMatchObject({
      permitted: false,
    })
    expect(await renameGoal(token, 'gol_other')).toMatchObject({
      permitted: false,
    })
  })
})

describe('headless worker launched without --grant', () => {
  it('stays in the Run project and holds no Goal or Issue creation', async () => {
    const token = await launch()
    expect(await renameGoal(token, 'gol_run')).toMatchObject({
      permitted: false,
    })
    expect(await renameIssue(token, 'iss_other')).toMatchObject({
      permitted: false,
    })
    for (const projectId of ['prj_run', 'prj_other']) {
      expect(await createGoal(token, { projectId })).toMatchObject({
        permitted: false,
      })
      expect(await createIssue(token, { projectId })).toMatchObject({
        permitted: false,
      })
    }
    // The project guard alone also keeps it inside the Run project.
    const result = await send(token, {
      method: 'GET',
      route: '/issues',
      baseUrl: '/v1/organizations/org/issues',
      guard: issueTeamAuthorization(),
    })
    expect(result.locals.issueTeamAccess).toMatchObject({
      readableProjectIds: ['prj_run'],
    })
  })
})

describe('orchestrator worker and granted creation', () => {
  it('lets an orchestrator create Goals and Issues in its project only', async () => {
    const token = await launch({ executionId: 'exec_orchestrator' })
    expect(await createGoal(token, { projectId: 'prj_run' })).toMatchObject({
      permitted: true,
    })
    expect(await createGoal(token, { projectId: 'INV' })).toMatchObject({
      permitted: true,
    })
    expect(await createIssue(token, { projectId: 'prj_run' })).toMatchObject({
      passed: true,
    })
    for (const projectId of ['prj_other', 'prj_secret']) {
      expect(await createGoal(token, { projectId })).toMatchObject({
        permitted: false,
      })
      expect(await createIssue(token, { projectId })).toMatchObject({
        permitted: false,
      })
    }
    expect(
      await createIssue(token, {
        projectId: 'prj_run',
        parentIssueId: 'iss_other',
      })
    ).toMatchObject({ permitted: false })
  })

  it('lets a granted worker create Goals where the launcher can write', async () => {
    const token = await launch({ grants: ['goal.manage'] })
    for (const projectId of ['prj_run', 'prj_other'])
      expect(await createGoal(token, { projectId })).toMatchObject({
        permitted: true,
      })
    for (const projectId of ['prj_view', 'prj_secret'])
      expect(await createGoal(token, { projectId })).toMatchObject({
        permitted: false,
      })
    expect(
      await createGoal(token, { projectId: 'prj_run', actorUserId: 'usr_x' })
    ).toMatchObject({ permitted: false })
    // goal.manage is not issue.create.
    expect(await createIssue(token, { projectId: 'prj_run' })).toMatchObject({
      permitted: false,
    })
  })

  it('creates in its own project with a grant even when no person launched the Run', async () => {
    mocks.runCreator = null
    const token = await launch({ grants: ['goal.manage', 'issue.create'] })
    expect(await createGoal(token, { projectId: 'prj_run' })).toMatchObject({
      permitted: true,
    })
    expect(await createIssue(token, { projectId: 'prj_run' })).toMatchObject({
      permitted: true,
    })
    for (const result of [
      await createGoal(token, { projectId: 'prj_other' }),
      await createIssue(token, { projectId: 'prj_other' }),
    ])
      expect(result).toMatchObject({ permitted: false })
  })
})

describe('access requests from a refused worker', () => {
  const file = (token: string, issueId: string, capability: string) =>
    send(token, {
      method: 'POST',
      route: '/delivery/executions/:executionId/access-requests',
      params: { executionId: 'exec_worker' },
      body: { issueId, capability, reason: 'Needed' },
    })
  const record = (issueId: string, capability: string) =>
    createAccessRequest('org', 'exec_worker', 'token', {
      issueId,
      capability: capability as 'goal.manage',
      reason: 'Needed',
    })

  it('may always file for itself', async () => {
    const token = await launch()
    expect(await file(token, 'iss_assigned', 'goal.manage')).toMatchObject({
      permitted: true,
    })
    expect((await record('iss_assigned', 'goal.manage')).error).toBeNull()
  })

  it('records a capability request naming an Issue in another project the launcher reads', async () => {
    expect((await record('iss_other', 'issue.create')).error).toBeNull()
    expect(mocks.accessRequests).toMatchObject([
      { issueId: 'iss_other', access: 'capability' },
    ])
  })

  it('refuses a request naming an Issue the launcher cannot read', async () => {
    expect((await record('iss_secret', 'issue.create')).error?.code).toBe(
      'projects/forbidden'
    )
    mocks.runCreator = null
    expect((await record('iss_other', 'issue.create')).error?.code).toBe(
      'projects/forbidden'
    )
    expect(mocks.accessRequests).toEqual([])
  })

  it('refuses a single-Issue request in another project, which approval could not honour', async () => {
    for (const capability of ['issue.read', 'issue.transition']) {
      const result = await record('iss_other', capability)
      expect(result.error?.code).toBe('projects/forbidden')
    }
    expect(mocks.accessRequests).toEqual([])
  })
})

/** A live credential of the launching session. */
const parentGrant = (
  scopeRole: 'worker' | 'orchestrator',
  overrides: Record<string, unknown> = {}
) => ({
  scopeRole,
  projectId: 'prj_run',
  issueIds: ['iss_run'],
  capabilities: null,
  ...overrides,
})

const issue = (
  executionId: string,
  input: { createdByExecutionId?: string; additionalCapabilities?: string[] }
) => issueDelegationToken('org', executionId, { ttlSeconds: 600, ...input })

const commentOn = (token: string, issueRef: string) =>
  send(token, {
    method: 'POST',
    route: '/issues/:issueRef/comments',
    params: { issueRef },
    body: { body: 'Done.' },
  })

describe('rights of a launched orchestrator', () => {
  it.each([
    ['a person', undefined, []],
    ['a person’s session', 'exec_parent', []],
    // Its own Issue differs from the worker's: the project is what it covers.
    [
      'an orchestrator on another Issue',
      'exec_parent',
      [parentGrant('orchestrator')],
    ],
  ])(
    'is an orchestrator’s when %s launches it',
    async (_launcher, createdByExecutionId, grants) => {
      mocks.parentGrants = grants
      const issued = await issue('exec_orchestrator', { createdByExecutionId })

      expect(issued.data?.extraCapabilities).toEqual(
        expect.arrayContaining(['goal.manage', 'issue.create'])
      )
      const token = issued.data!.token
      expect(await commentOn(token, 'iss_run')).toMatchObject({
        permitted: true,
      })
      expect(await createGoal(token, { projectId: 'prj_run' })).toMatchObject({
        permitted: true,
      })
    }
  )

  it('is refused to a worker, which also cannot pass on a right it lacks', async () => {
    mocks.parentGrants = [parentGrant('worker', { issueIds: ['iss_assigned'] })]

    const orchestrator = await issue('exec_orchestrator', {
      createdByExecutionId: 'exec_parent',
    })
    expect(orchestrator.error?.message).toContain('is not an orchestrator')

    const granted = await issue('exec_worker', {
      createdByExecutionId: 'exec_parent',
      additionalCapabilities: ['goal.manage'],
    })
    expect(granted.error?.message).toContain('does not hold: goal.manage')
    expect(mocks.tokens.size).toBe(0)
  })

  it.each([
    ['names', 'prj_run', 'does not cover INV-1'],
    ['does not name', 'prj_other', 'does not cover the Issue of this launch'],
  ])(
    'a refusal %s the Issue by whether the launcher may read it',
    async (_verb, projectId, message) => {
      mocks.parentGrants = [parentGrant('worker', { projectId })]

      const refused = await issue('exec_worker', {
        createdByExecutionId: 'exec_parent',
      })

      expect(refused.error?.message).toContain(message)
    }
  )

  it.each([
    ['the credential cannot read Issues', ['execution.self.read'], null],
    ['the Issue belongs to a Team not listed for it', null, 'team_closed'],
  ])('keeps the Issue unnamed when %s', async (_why, capabilities, teamId) => {
    mocks.parentGrants = [parentGrant('worker', { capabilities })]
    mocks.retrieveIssue.mockResolvedValue({
      data: {
        id: 'iss_assigned',
        identifier: 'INV-1',
        projectId: 'prj_run',
        teamId,
      },
      error: null,
    })

    const refused = await issue('exec_worker', {
      createdByExecutionId: 'exec_parent',
    })

    expect(refused.error?.message).toContain('the Issue of this launch')
    expect(refused.error?.message).not.toContain('INV-1')
  })
})

describe('rights of a launched documentation writer', () => {
  const setDocsPolicy = (token: string, projectId: string) =>
    send(token, {
      method: 'PUT',
      route: '/projects/:projectId/docs/policy',
      params: { projectId },
    })

  it('publishes in its own project and in no other', async () => {
    mocks.parentGrants = [parentGrant('orchestrator')]
    const token = await launch({ executionId: 'exec_documenter' })

    expect(
      (await verifyDelegationToken('org', token)).data?.capabilities
    ).toContain('documentation.manage')
    expect(await setDocsPolicy(token, 'prj_run')).toMatchObject({
      permitted: true,
    })
    expect(await setDocsPolicy(token, 'prj_other')).toMatchObject({
      permitted: false,
    })
    expect(await renameIssue(token, 'iss_other')).toMatchObject({
      permitted: false,
    })
  })

  it('cannot publish when its launcher cannot', async () => {
    mocks.parentGrants = [parentGrant('worker', { issueIds: ['iss_assigned'] })]
    const token = await launch({ executionId: 'exec_documenter' })

    expect(await setDocsPolicy(token, 'prj_run')).toMatchObject({
      permitted: false,
    })
  })
})
