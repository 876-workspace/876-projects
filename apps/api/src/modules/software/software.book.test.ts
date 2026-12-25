import { beforeEach, describe, expect, it, vi } from 'vitest'

import { providers, setProvidersForTest } from '../../providers/index.js'
import { completeProjectAccessPrisma } from '../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  detail: vi.fn(),
  understanding: vi.fn(),
  why: vi.fn(),
  prisma: {
    project: { findFirst: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    softwareEntity: { findMany: vi.fn(), findFirst: vi.fn() },
    softwareStatement: { findMany: vi.fn() },
    softwareSetting: { findMany: vi.fn() },
    softwareBindingLink: { findMany: vi.fn() },
    verification: { findMany: vi.fn() },
  },
}))

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../docs/docs.why.js', () => ({ why: mocks.why }))
vi.mock('./knowledge.understanding.js', () => ({
  entityUnderstanding: mocks.understanding,
}))
vi.mock('./software.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./software.service.js')>()),
  detail: mocks.detail,
}))

const { catalog, book } = await import('./software.book.js')

const person = {
  kind: 'person' as const,
  userId: 'usr_1',
  executionId: null,
  delegatedProjectId: null,
}

function entityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'swent_1',
    tenantId: 'ten_a',
    projectId: 'prj_a',
    key: 'late-fees',
    slug: 'late-fees',
    name: 'Late fees',
    aliases: [],
    kind: 'module',
    profile: 'generic',
    summary: 'Charges a fee on overdue invoices.',
    lifecycle: 'active',
    docDepth: 'stub',
    reviewState: 'accepted',
    origin: 'seed',
    evidenceSource: 'repository',
    confidence: 'high',
    verificationState: 'confirmed',
    parentEntityId: null,
    docPageId: null,
    attributes: null,
    clientVisible: false,
    revision: 1,
    archivedAt: null,
    createdAt: 1n,
    updatedAt: 1n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === 'ten_a' ? 'org_a' : tenantId === 'ten_b' ? 'org_b' : null,
  })
  setProvidersForTest({
    identity: {
      ...providers.identity,
      loadCoreTeamPeople: async (organizationId: string) =>
        organizationId === 'org_a'
          ? [
              {
                userId: 'usr_1',
                membershipId: 'mem_1',
                organizationRole: 'member',
                memberType: 'member',
                status: 'active',
                projectsAccess: true,
                permissions: ['projects.view', 'docs.maintain'],
              },
            ]
          : [],
    },
  })
  mocks.resolveTenant.mockImplementation(async (org: string) =>
    org === 'org_a'
      ? { id: 'ten_a', organizationId: 'org_a' }
      : org === 'org_b'
        ? { id: 'ten_b', organizationId: 'org_b' }
        : null
  )
  // Project "prj_a" and the private project exist only in organization A.
  mocks.resolveProject.mockImplementation(
    async (tenantId: string, ref: string) =>
      tenantId === 'ten_a' && (ref === 'prj_a' || ref === 'prj_private')
        ? {
            id: ref,
            key: ref.toUpperCase(),
            visibility: ref === 'prj_private' ? 'private' : 'organization',
          }
        : null
  )
  mocks.prisma.project.findFirst.mockImplementation(
    async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      tenantId: 'ten_a',
      key: where.id.toUpperCase(),
      name: 'Invoice',
      description: null,
      visibility: where.id === 'prj_private' ? 'private' : 'organization',
    })
  )
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.softwareEntity.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.verification.findMany.mockResolvedValue([])
  mocks.prisma.softwareBindingLink.findMany.mockResolvedValue([])
  mocks.prisma.softwareSetting.findMany.mockResolvedValue([])
})

describe('software catalog tree', () => {
  it('counts rules, proof, differences and questions per module and flags a missing source', async () => {
    mocks.prisma.softwareEntity.findMany.mockResolvedValue([
      entityRow(),
      entityRow({
        id: 'swent_2',
        key: 'gone',
        name: 'Gone',
        attributes: { catalogDiscovery: { state: 'missing' } },
      }),
    ])
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      {
        id: 'swst_1',
        entityId: 'swent_1',
        intent: 'agreed',
        observed: 'matches',
        updatedAt: 5n,
        reviewedAt: 6n,
      },
      {
        id: 'swst_2',
        entityId: 'swent_1',
        intent: 'undecided',
        observed: 'differs',
        updatedAt: 5n,
        reviewedAt: null,
      },
    ])
    mocks.prisma.verification.findMany.mockResolvedValue([
      {
        subjectId: 'swst_1',
        status: 'passed',
        createdAt: 9n,
        verifiedAt: 9n,
      },
    ])
    const result = await catalog(person, 'org_a', 'prj_a')
    expect(result.error).toBeNull()
    const [first, second] = result.data!.entities
    expect(first!.coverage).toEqual({
      statements: 2,
      agreed: 1,
      verified: 1,
      reviewed: 1,
      differs: 1,
      undecided: 1,
    })
    expect(first!.missingSource).toBe(false)
    expect(second!.missingSource).toBe(true)
    expect(second!.coverage.statements).toBe(0)
    expect(
      mocks.prisma.softwareEntity.findMany.mock.calls[0]![0].where
    ).toEqual(
      expect.objectContaining({ tenantId: 'ten_a', projectId: 'prj_a' })
    )
  })

  it('does not read a project of another organization', async () => {
    const result = await catalog(person, 'org_b', 'prj_a')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/project-not-found')
    expect(mocks.prisma.softwareEntity.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.softwareStatement.findMany).not.toHaveBeenCalled()
  })

  it('does not name a private project to a person who is not a member', async () => {
    const result = await catalog(person, 'org_a', 'prj_private')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/project-not-found')
    expect(mocks.prisma.softwareEntity.findMany).not.toHaveBeenCalled()
    mocks.prisma.projectMember.findFirst.mockResolvedValue({
      id: 'pmem_1',
      role: 'viewer',
    })
    const member = await catalog(person, 'org_a', 'prj_private')
    expect(member.error).toBeNull()
  })
})

describe('module book', () => {
  it('never reads the module of a private project for a non-member or another organization', async () => {
    mocks.understanding.mockResolvedValue({
      data: null,
      error: { code: 'projects/project-not-found' },
    })
    const hidden = await book(person, 'org_a', 'prj_private', 'late-fees', {
      canReadPlans: false,
    })
    expect(hidden.data).toBeNull()
    expect(mocks.detail).not.toHaveBeenCalled()
    const other = await book(person, 'org_b', 'prj_a', 'late-fees', {
      canReadPlans: false,
    })
    expect(other.data).toBeNull()
    expect(other.error?.code).toBe('projects/project-not-found')
  })
})
