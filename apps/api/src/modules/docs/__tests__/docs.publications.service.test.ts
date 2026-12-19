import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: {
    listPublications: vi.fn(),
    findPublication: vi.fn(),
    listPublicationPages: vi.fn(),
    provisionPublicationTx: vi.fn(),
  },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => ({
  countEntitiesByKind: vi.fn(async () => ({})),
}))
vi.mock('../docs.policy.js', () => ({
  resolveDocsPolicy: vi.fn(async () => ({
    enforcement: 'advisory',
    scope: 'contracts',
  })),
}))
vi.mock('../docs.contract-coverage.js', () => ({
  loadContractItems: vi.fn(async () => []),
  summarizeContractCoverage: vi.fn(() => ({ byPublication: [] })),
  errorReference: vi.fn(async () => []),
}))
vi.mock('../docs.reference-contracts.js', () => ({
  apiIntroductionEvidence: vi.fn(),
  introductionWithPages: vi.fn(() => []),
  sdkSetupEvidence: vi.fn(async () => ({})),
  setupWithPages: vi.fn(() => []),
  uncoveredEndpoints: vi.fn(async () => []),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    docsPage: { count: vi.fn(async () => 3) },
    project: { findFirst: vi.fn(async () => ({ name: 'CRM' })) },
    softwareEntity: {
      findFirst: vi.fn(async () => ({ key: 'packages/crm-support' })),
    },
  },
}))
vi.mock('../docs.publications.repository.js', () => mocks.repository)

const service = await import('../docs.publications.js')

const row = {
  id: 'dpbk_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  kind: 'sdk-reference',
  title: 'CRM Support SDK reference',
  slug: 'sdk-reference-packages-crm-support',
  description: null,
  subjectEntityId: 'swent_support',
  visibility: 'internal',
  profile: 'stripe',
  position: 5,
  createdAt: 10n,
  updatedAt: 11n,
}

describe('publications service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  })

  it('lists publications with their page counts', async () => {
    mocks.repository.listPublications.mockResolvedValue([
      { publication: row, pageCount: 4 },
    ])
    const result = await service.listPublications('org_1', 'CRM')
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'list',
      data: [
        expect.objectContaining({
          object: 'projects.docs-publication',
          id: 'dpbk_1',
          kind: 'sdk-reference',
          subjectEntityId: 'swent_support',
          pageCount: 4,
          createdAt: 10,
          updatedAt: 11,
        }),
      ],
      missing: [],
    })
  })

  it('retrieves a publication by slug with its page tree', async () => {
    mocks.repository.findPublication.mockResolvedValue(row)
    mocks.repository.listPublicationPages.mockResolvedValue([
      {
        id: 'dpg_1',
        key: 'sdk',
        title: 'SDK',
        unitKind: 'sdk-resource',
        unitKey: 'sdk-resource:packages/crm-support/requests',
        parentPageId: null,
        navigationOrder: 0,
      },
    ])
    const result = await service.retrievePublication(
      'org_1',
      'CRM',
      'sdk-reference-packages-crm-support'
    )
    expect(mocks.repository.findPublication).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'sdk-reference-packages-crm-support'
    )
    expect(result.data).toMatchObject({
      pageCount: 1,
      pages: [{ id: 'dpg_1', children: [] }],
    })
  })

  it('returns not found for an unknown publication and project', async () => {
    mocks.repository.findPublication.mockResolvedValue(null)
    expect(
      (await service.retrievePublication('org_1', 'CRM', 'nope')).error?.code
    ).toBe('projects/not-found')
    mocks.projects.resolveProject.mockResolvedValue(null)
    expect((await service.listPublications('org_1', 'NOPE')).error?.code).toBe(
      'projects/project-not-found'
    )
  })

  it('provisions through the repository and reports invalid subjects', async () => {
    mocks.repository.provisionPublicationTx.mockResolvedValueOnce({
      publication: row,
      created: false,
    })
    const ok = await service.provisionPublication('org_1', 'CRM', {
      kind: 'sdk-reference',
      subjectEntityId: 'swent_support',
    })
    expect(ok.data).toMatchObject({ id: 'dpbk_1', pageCount: 3 })
    mocks.repository.provisionPublicationTx.mockRejectedValueOnce(
      new Error('Publication subject entity not found in this project.')
    )
    const refused = await service.provisionPublication('org_1', 'CRM', {
      kind: 'sdk-reference',
      subjectEntityId: 'swent_unknown',
    })
    expect(refused.error?.code).toBe('projects/invalid-request')
  })
})
