import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prisma,
  repository,
  service,
  eventWrite,
  tenants,
  issues,
  projects,
  loadCoreTeamPeople,
} = vi.hoisted(() => ({
  prisma: {
    project: { findFirst: vi.fn() },
    projectMember: {
      findMany: vi.fn(async (): Promise<Array<{ role: string }>> => []),
    },
    projectTeam: { findMany: vi.fn(async () => []) },
  },
  repository: {
    retrieveExecution: vi.fn(),
    retrieveBrief: vi.fn(),
    listBriefPhaseIssueIds: vi.fn(async () => []),
    createDelegationToken: vi.fn(),
    retrieveDelegationGrant: vi.fn(),
    retrieveDelegationTokenBySourceRef: vi.fn(),
    listLiveDelegationTokensByExecution: vi.fn(async () => []),
    listExecutionsByRun: vi.fn(async () => []),
  },
  service: {
    resolveEnabledTenant: vi.fn(),
    resolveRun: vi.fn(),
  },
  eventWrite: {
    recordDeliveryEvent: vi.fn(),
  },
  tenants: {
    resolveTenant: vi.fn(),
  },
  issues: {
    retrieve: vi.fn(),
  },
  projects: {
    retrieve: vi.fn(),
  },
  loadCoreTeamPeople: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => service)
vi.mock('../delivery.event-write.js', () => eventWrite)
vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople,
  teamPrincipal: (tenantId: string, person: Record<string, unknown>) => ({
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions ?? [],
  }),
}))

const delegationService = await import('../delivery.delegation-service.js')
const workerAuth = await import('../delivery.worker-authorization.js')

const NOW = 1793000000n

describe('agent authority inheritance (Item 5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    repository.retrieveExecution.mockResolvedValue({
      id: 'agex_1',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      parentExecutionId: null,
      assignedIssueId: 'iss_1',
      briefId: null,
      role: 'implementer',
      status: 'running',
    })
    repository.createDelegationToken.mockImplementation(async (data) => ({
      ...data,
      revokedAt: null,
    }))
    issues.retrieve.mockResolvedValue({
      data: { id: 'iss_1', projectId: 'prj_prv', parentIssueId: null },
      error: null,
    })
    projects.retrieve.mockResolvedValue({
      data: { id: 'prj_prv' },
      error: null,
    })
  })

  it('blocks a member without private project access from issuing a delegation token (404)', async () => {
    repository.retrieveExecution.mockResolvedValue({
      id: 'agex_1',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      parentExecutionId: null,
      assignedIssueId: 'iss_1',
      briefId: null,
      role: 'implementer',
      status: 'running',
      personUserId: 'usr_member',
    })
    service.resolveRun.mockResolvedValue({
      data: {
        id: 'imprun_1',
        projectId: 'prj_prv',
        issueId: 'iss_1',
        createdByUserId: 'usr_member',
      },
      error: null,
    })
    prisma.project.findFirst.mockResolvedValue({
      id: 'prj_prv',
      tenantId: 'ten_1',
      visibility: 'private',
    })
    prisma.projectMember.findMany.mockResolvedValue([])
    loadCoreTeamPeople.mockResolvedValue([
      {
        membershipId: 'mem_member',
        userId: 'usr_member',
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: [],
      },
    ])

    const result = await delegationService.issueDelegationToken(
      'org_1',
      'agex_1',
      {}
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/project-not-found')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()
  })

  it('refuses write delegation tokens for a project viewer but permits strictly read-only tokens', async () => {
    repository.retrieveExecution.mockResolvedValue({
      id: 'agex_1',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      parentExecutionId: null,
      assignedIssueId: 'iss_1',
      briefId: null,
      role: 'implementer',
      status: 'running',
      personUserId: 'usr_viewer',
    })
    service.resolveRun.mockResolvedValue({
      data: {
        id: 'imprun_1',
        projectId: 'prj_prv',
        issueId: 'iss_1',
        createdByUserId: 'usr_viewer',
      },
      error: null,
    })
    prisma.project.findFirst.mockResolvedValue({
      id: 'prj_prv',
      tenantId: 'ten_1',
      visibility: 'private',
    })
    prisma.projectMember.findMany.mockResolvedValue([{ role: 'viewer' }])
    loadCoreTeamPeople.mockResolvedValue([
      {
        membershipId: 'mem_viewer',
        userId: 'usr_viewer',
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: [],
      },
    ])

    // Default capabilities include write capabilities -> refused with 403.
    const writeAttempt = await delegationService.issueDelegationToken(
      'org_1',
      'agex_1',
      {}
    )
    expect(writeAttempt.data).toBeNull()
    expect(writeAttempt.error?.code).toBe('projects/forbidden')
    expect(repository.createDelegationToken).not.toHaveBeenCalled()

    // Explicit read-only capabilities -> permitted.
    const readOnlyAttempt = await delegationService.issueDelegationToken(
      'org_1',
      'agex_1',
      { capabilities: ['issue.read', 'run.read', 'execution.self.read'] }
    )
    expect(readOnlyAttempt.error).toBeNull()
    expect(repository.createDelegationToken).toHaveBeenCalledTimes(1)
  })

  it('stores the granted capabilities on the issued token row', async () => {
    service.resolveRun.mockResolvedValue({
      data: {
        id: 'imprun_1',
        projectId: 'prj_prv',
        issueId: 'iss_1',
        createdByUserId: null,
      },
      error: null,
    })
    const granted = ['issue.update', 'issue.transition', 'issue.comment.write']
    const issued = await delegationService.issueDelegationToken(
      'org_1',
      'agex_1',
      { additionalCapabilities: granted }
    )
    expect(issued.error).toBeNull()
    const stored = repository.createDelegationToken.mock.calls[0]![0]
    expect(stored.scopeRole).toBe('worker')
    expect(stored.capabilities).toEqual(expect.arrayContaining(granted))
  })

  it('attaches launchedByUserId on verified claims and enforces live launcher revocation and viewer ceiling on worker requests', async () => {
    service.resolveRun.mockResolvedValue({
      data: {
        id: 'imprun_1',
        projectId: 'prj_prv',
        issueId: 'iss_1',
        createdByUserId: 'usr_editor',
      },
      error: null,
    })
    repository.retrieveDelegationGrant.mockResolvedValue({
      token: {
        id: 'delt_1',
        tenantId: 'ten_1',
        executionId: 'agex_1',
        runId: 'imprun_1',
        projectId: 'prj_prv',
        briefId: null,
        phaseId: null,
        issueIds: ['iss_1'],
        readIssueIds: [],
        extraIssueGrants: [],
        capabilities: null,
        scopeRole: 'worker',
        revokedAt: null,
        expiresAt: NOW + 99999999n,
      },
      execution: {
        status: 'running',
        parentExecutionId: null,
        briefId: null,
      },
      personUserId: 'usr_editor',
    })

    const verified = await delegationService.verifyDelegationToken(
      'org_1',
      'pjdt_raw'
    )
    expect(verified.error).toBeNull()
    expect(verified.data?.launchedByUserId).toBe('usr_editor')

    prisma.project.findFirst.mockResolvedValue({
      id: 'prj_prv',
      tenantId: 'ten_1',
      visibility: 'private',
    })
    loadCoreTeamPeople.mockResolvedValue([
      {
        membershipId: 'mem_editor',
        userId: 'usr_editor',
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: [],
      },
    ])

    // 1. Launcher is editor -> worker can read AND write assigned issue.
    prisma.projectMember.findMany.mockResolvedValue([{ role: 'editor' }])
    const readAsEditor = await workerAuth.authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_raw',
      method: 'GET',
      route: '/issues/:issueRef',
      params: { issueRef: 'iss_1' },
      body: {},
    })
    expect(readAsEditor).toBe(true)
    const writeAsEditor = await workerAuth.authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_raw',
      method: 'POST',
      route: '/issues/:issueRef/comments',
      params: { issueRef: 'iss_1' },
      body: { body: 'hello' },
    })
    expect(writeAsEditor).toBe(true)

    // 2. Launcher is demoted to viewer -> live worker token keeps read, IMMEDIATELY loses write.
    prisma.projectMember.findMany.mockResolvedValue([{ role: 'viewer' }])
    const readAsViewer = await workerAuth.authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_raw',
      method: 'GET',
      route: '/issues/:issueRef',
      params: { issueRef: 'iss_1' },
      body: {},
    })
    expect(readAsViewer).toBe(true)
    const writeAsViewer = await workerAuth.authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_raw',
      method: 'POST',
      route: '/issues/:issueRef/comments',
      params: { issueRef: 'iss_1' },
      body: { body: 'blocked' },
    })
    expect(writeAsViewer).toBe(false)

    // 3. Launcher is removed from private project -> live worker token IMMEDIATELY loses read too.
    prisma.projectMember.findMany.mockResolvedValue([])
    const readAfterRemoval = await workerAuth.authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_raw',
      method: 'GET',
      route: '/issues/:issueRef',
      params: { issueRef: 'iss_1' },
      body: {},
    })
    expect(readAfterRemoval).toBe(false)
  })
})
