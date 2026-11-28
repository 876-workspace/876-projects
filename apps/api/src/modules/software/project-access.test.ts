import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  projectFindMany: vi.fn(),
  projectFindFirst: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  projectMemberFindMany: vi.fn(),
  projectTeamFindMany: vi.fn(),
  executionFindFirst: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    project: {
      findMany: mocks.projectFindMany,
      findFirst: mocks.projectFindFirst,
    },
    projectMember: {
      findFirst: mocks.projectMemberFindFirst,
      findMany: mocks.projectMemberFindMany,
    },
    projectTeam: { findMany: mocks.projectTeamFindMany },
    execution: { findFirst: mocks.executionFindFirst },
  },
}))
vi.mock('../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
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
    kind: 'human' as const,
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions,
  }),
}))
vi.mock('../teams/index.js', () => ({
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
  TeamOperationError: class extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../projects/index.js', () => ({ resolveProject: mocks.resolveProject }))

const {
  evaluateProjectAccess,
  getAccessibleProjectScope,
  isOrganizationAdminRole,
} = await import('./project-access.js')

const TENANT = 'ten_1'
const ORG = 'org_1'
const PUBLIC_PROJECT = {
  id: 'prj_pub',
  tenantId: TENANT,
  visibility: 'organization',
}
const PRIVATE_PROJECT = {
  id: 'prj_priv',
  tenantId: TENANT,
  visibility: 'private',
}

const ADMIN = {
  membershipId: 'mem_admin',
  userId: 'usr_admin',
  organizationRole: 'admin',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit'],
}
const MEMBER = {
  membershipId: 'mem_member',
  userId: 'usr_member',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit'],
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

function personActor(userId: string) {
  return {
    kind: 'person' as const,
    userId,
    executionId: null,
    delegatedProjectId: null,
    organizationId: ORG,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loadCoreTeamPeople.mockResolvedValue([ADMIN, MEMBER, GUEST])
  mocks.projectMemberFindFirst.mockResolvedValue(null)
  mocks.projectMemberFindMany.mockResolvedValue([])
  mocks.projectTeamFindMany.mockResolvedValue([])
  mocks.projectFindMany.mockResolvedValue([PUBLIC_PROJECT, PRIVATE_PROJECT])
  mocks.canReadTeamIssue.mockResolvedValue(false)
  mocks.canEditTeamIssue.mockResolvedValue(false)
})

describe('one project access function (D11)', () => {
  it('recognizes canonical admin organization roles', () => {
    expect(isOrganizationAdminRole('super-admin')).toBe(true)
    expect(isOrganizationAdminRole('super_admin')).toBe(true)
    expect(isOrganizationAdminRole('admin')).toBe(true)
    expect(isOrganizationAdminRole('owner')).toBe(true)
    expect(isOrganizationAdminRole('staff')).toBe(false)
    expect(isOrganizationAdminRole('member')).toBe(false)
    expect(isOrganizationAdminRole('guest')).toBe(false)
  })

  it('lets org admins read and write both public and private projects without roster entries', async () => {
    const actor = personActor(ADMIN.userId)
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'write')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'write')).allowed).toBe(true)

    const scope = await getAccessibleProjectScope(TENANT, actor)
    expect(scope.unrestricted).toBe(true)
    expect(scope.hiddenIds).toEqual([])
  })

  it('lets org members read/write public projects and hides private projects they are not added to', async () => {
    const actor = personActor(MEMBER.userId)
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'write')).allowed).toBe(true)

    const privRead = await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')
    expect(privRead.allowed).toBe(false)
    if (!privRead.allowed) {
      expect(privRead.reason).toBe('not-found')
      expect(privRead.error.httpStatus).toBe(404)
    }

    const scope = await getAccessibleProjectScope(TENANT, actor)
    expect(scope.unrestricted).toBe(false)
    expect([...scope.readableIds]).toEqual(['prj_pub'])
    expect(scope.hiddenIds).toEqual(['prj_priv'])
  })

  it('lets a project viewer read but refuses writes with 403 on both public and private projects', async () => {
    const actor = personActor(MEMBER.userId)
    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'viewer' })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PUBLIC_PROJECT.id, role: 'viewer' },
      { projectId: PRIVATE_PROJECT.id, role: 'viewer' },
    ])

    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'read')).allowed).toBe(true)
    const pubWrite = await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'write')
    expect(pubWrite.allowed).toBe(false)
    if (!pubWrite.allowed) {
      expect(pubWrite.reason).toBe('forbidden')
      expect(pubWrite.error.httpStatus).toBe(403)
    }

    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(true)
    const privWrite = await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'write')
    expect(privWrite.allowed).toBe(false)
    if (!privWrite.allowed) expect(privWrite.error.httpStatus).toBe(403)
  })

  it('hides every project from a guest unless added via roster or allowed ProjectTeam', async () => {
    const actor = personActor(GUEST.userId)

    // Not added: both public and private are 404 not found.
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, actor, 'read')).allowed).toBe(false)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(false)

    // Added to private project as editor: can read & write private, public still hidden.
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: 'prj_priv', role: 'editor' },
    ])
    const scope = await getAccessibleProjectScope(TENANT, actor)
    expect([...scope.readableIds]).toEqual(['prj_priv'])
    expect([...scope.writableIds]).toEqual(['prj_priv'])
    expect(scope.hiddenIds).toEqual(['prj_pub'])

    // Team grant (active member of linked ProjectTeam with allowGuests) grants access.
    mocks.projectMemberFindFirst.mockResolvedValue(null)
    mocks.projectTeamFindMany.mockResolvedValue([{ projectId: 'prj_priv', teamId: 'team_g' }])
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockResolvedValue(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'write')).allowed).toBe(true)
  })

  it('grants private project access through an active ProjectTeam membership, not non-member open read', async () => {
    const actor = personActor(MEMBER.userId)
    mocks.projectTeamFindMany.mockResolvedValue([{ projectId: 'prj_priv', teamId: 'team_open' }])
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockResolvedValue(false)

    // Non-member of open team cannot read a private project.
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(false)

    // Active member of linked team can read and write the private project.
    mocks.canEditTeamIssue.mockResolvedValue(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, actor, 'write')).allowed).toBe(true)
  })

  it('bounds an agent credential to its project and never exceeds its launcher authority', async () => {
    const launcher = personActor(MEMBER.userId)
    // Member is NOT a member of PRIVATE_PROJECT, so even a worker pointing at PRIVATE_PROJECT is denied.
    const overreachingAgent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_1',
      delegatedProjectId: 'prj_priv',
      organizationId: ORG,
      launcher,
    }
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, overreachingAgent, 'read')).allowed).toBe(false)

    // Worker scoped to PUBLIC_PROJECT cannot read PRIVATE_PROJECT even if launcher is admin.
    const adminWorker = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_2',
      delegatedProjectId: 'prj_pub',
      organizationId: ORG,
      launcher: personActor(ADMIN.userId),
    }
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, adminWorker, 'read')).allowed).toBe(true)
    expect((await evaluateProjectAccess(PRIVATE_PROJECT, adminWorker, 'read')).allowed).toBe(false)

    // Worker launched by a project viewer cannot write to that project.
    mocks.projectMemberFindFirst.mockResolvedValue({ role: 'viewer' })
    mocks.projectMemberFindMany.mockResolvedValue([
      { projectId: PUBLIC_PROJECT.id, role: 'viewer' },
    ])
    const viewerWorker = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_3',
      delegatedProjectId: 'prj_pub',
      organizationId: ORG,
      launcher,
    }
    expect((await evaluateProjectAccess(PUBLIC_PROJECT, viewerWorker, 'read')).allowed).toBe(true)
    const writeDecision = await evaluateProjectAccess(PUBLIC_PROJECT, viewerWorker, 'write')
    expect(writeDecision.allowed).toBe(false)
    if (!writeDecision.allowed) expect(writeDecision.error.httpStatus).toBe(403)
  })
})
