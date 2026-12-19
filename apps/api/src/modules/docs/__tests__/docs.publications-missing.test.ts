import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: { countEntitiesByKind: vi.fn() },
  policy: { resolveDocsPolicy: vi.fn() },
  repository: { listPublications: vi.fn() },
  prisma: { project: { findFirst: vi.fn() } },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.policy.js', () => mocks.policy)
vi.mock('../docs.publications.repository.js', () => mocks.repository)
vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))

const { listPublications } = await import('../docs.publications.js')

function publication(kind: string, slug: string) {
  return {
    id: `dpub_${slug}`,
    projectId: 'prj_1',
    kind,
    title: `876 Projects ${kind}`,
    slug,
    description: null,
    subjectEntityId: null,
    visibility: 'internal',
    profile: 'stripe',
    position: 0,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-02T00:00:00Z'),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.prisma.project.findFirst.mockResolvedValue({ name: '876 Projects' })
  mocks.software.countEntitiesByKind.mockResolvedValue({
    'api-endpoint': 12,
    'sdk-method': 4,
    error: 0,
  })
})

describe('listPublications missing publications', () => {
  it('lists required reference publications that have no pages', async () => {
    mocks.policy.resolveDocsPolicy.mockResolvedValue({
      enforcement: 'required',
      scope: 'contracts',
    })
    mocks.repository.listPublications.mockResolvedValue([
      { publication: publication('sdk-reference', 'sdk'), pageCount: 3 },
      { publication: publication('api-reference', 'api'), pageCount: 0 },
    ])
    const result = await listPublications('org_1', 'prj_1')
    expect(result.error).toBeNull()
    expect(result.data?.data.map((row) => row.slug)).toEqual(['sdk', 'api'])
    expect(result.data?.missing).toEqual([
      {
        kind: 'api-reference',
        title: expect.stringMatching(/^876 Projects /),
        reason: 'The project has 12 API endpoints.',
      },
    ])
  })

  it('reports nothing missing when enforcement is advisory', async () => {
    mocks.policy.resolveDocsPolicy.mockResolvedValue({
      enforcement: 'advisory',
      scope: 'all',
    })
    mocks.repository.listPublications.mockResolvedValue([])
    const result = await listPublications('org_1', 'prj_1')
    expect(result.data?.missing).toEqual([])
  })
})
