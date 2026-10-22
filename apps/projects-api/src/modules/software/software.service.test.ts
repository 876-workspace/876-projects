import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  delivery: { listProjectRepositories: vi.fn() },
  repository: {
    withTransaction: vi.fn(),
    lockReconcileRun: vi.fn(),
    findTransactionRepositoryChange: vi.fn(),
    createRepositoryChangeWithPaths: vi.fn(),
    confirmRepositoryChangeObservation: vi.fn(),
    moduleEnabled: vi.fn(),
    getById: vi.fn(),
    getByKey: vi.fn(),
    subjectBelongsToProject: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    upsertBinding: vi.fn(),
    createBindingLink: vi.fn(),
  },
}))

vi.mock('../tenants/index.js', () => mocks.tenants)
vi.mock('../projects/index.js', () => mocks.projects)
vi.mock('../delivery/index.js', () => mocks.delivery)
vi.mock('./software.repository.js', () => mocks.repository)

const service = await import('./software.service.js')
const input = {
  key: 'customer-segments',
  name: 'Customer Segments',
  aliases: [],
  kind: 'feature' as const,
  profile: 'product-feature' as const,
  summary: 'Reusable customer groups.',
  lifecycle: 'active' as const,
  docDepth: 'stub' as const,
  evidenceSource: 'repository' as const,
  confidence: 'medium' as const,
  verificationState: 'observed' as const,
  clientVisible: false,
}
const row = {
  id: 'swent_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  ...input,
  reviewState: 'proposed',
  origin: 'agent',
  parentEntityId: null,
  docPageId: null,
  attributes: null,
  revision: 1,
  archivedAt: null,
  createdAt: 1n,
  updatedAt: 1n,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.repository.moduleEnabled.mockResolvedValue(true)
  mocks.repository.getByKey.mockResolvedValue(null)
  mocks.repository.getById.mockResolvedValue(row)
  mocks.repository.subjectBelongsToProject.mockResolvedValue(true)
  mocks.repository.list.mockResolvedValue([])
  mocks.repository.create.mockResolvedValue(row)
  mocks.repository.withTransaction.mockImplementation(
    async (callback: (tx: object) => Promise<unknown>) => callback({})
  )
  mocks.repository.findTransactionRepositoryChange.mockResolvedValue(null)
})

describe('software service ownership', () => {
  it('creates a basic concept without repository or source setup', async () => {
    const result = await service.upsert('org_1', 'prj_1', input)
    expect(result.error).toBeNull()
    expect(mocks.repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'ten_1',
        projectId: 'prj_1',
        key: input.key,
      })
    )
    expect(mocks.delivery.listProjectRepositories).not.toHaveBeenCalled()
  })

  it('accepts bounded local paths without a linked repository', async () => {
    mocks.repository.upsertBinding.mockResolvedValue({ id: 'binding_local' })
    mocks.repository.createBindingLink.mockResolvedValue({
      createdAt: 1n,
      updatedAt: 1n,
    })
    const result = await service.addBinding('org_1', 'prj_1', row.id, {
      kind: 'path',
      locator: 'src/late-fees.ts',
      role: 'implementation',
      evidenceSource: 'repository',
      confidence: 'high',
      verificationState: 'observed',
    })
    expect(result.error).toBeNull()
    expect(mocks.repository.upsertBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        repositoryId: null,
        locator: 'src/late-fees.ts',
      })
    )
    expect(mocks.delivery.listProjectRepositories).not.toHaveBeenCalled()
  })

  it('passes the proposed review-state filter into project-scoped listing', async () => {
    const result = await service.list('org_1', 'prj_1', {
      reviewState: 'proposed',
      limit: 20,
    })
    expect(result.error).toBeNull()
    expect(mocks.repository.list).toHaveBeenCalledWith('ten_1', 'prj_1', {
      reviewState: 'proposed',
      limit: 20,
      path: undefined,
    })
  })
  it('rejects a document outside the owning Project before creating an entity', async () => {
    mocks.repository.subjectBelongsToProject.mockResolvedValue(false)
    const result = await service.upsert('org_1', 'prj_1', {
      ...input,
      docPageId: 'wpg_foreign',
    })
    expect(result.error?.code).toBe('projects/software-entity-not-found')
    expect(mocks.repository.create).not.toHaveBeenCalled()
  })

  it('detects a parent cycle instead of saving it', async () => {
    mocks.repository.getByKey.mockResolvedValue(row)
    mocks.repository.getById.mockResolvedValue({
      ...row,
      id: 'swent_parent',
      parentEntityId: row.id,
    })
    const result = await service.upsert('org_1', 'prj_1', {
      ...input,
      expectedRevision: 1,
      parentEntityId: 'swent_parent',
    })
    expect(result.error?.code).toBe('projects/software-entity-conflict')
    expect(mocks.repository.update).not.toHaveBeenCalled()
  })

  it('rejects a source binding from an unlinked repository', async () => {
    mocks.delivery.listProjectRepositories.mockResolvedValue({
      data: [],
      error: null,
    })
    const result = await service.addBinding('org_1', 'prj_1', row.id, {
      kind: 'path',
      repositoryId: 'repo_foreign',
      locator: 'src/customer.ts',
      role: 'entry-point',
      evidenceSource: 'repository',
      confidence: 'high',
      verificationState: 'observed',
    })
    expect(result.error?.code).toBe('projects/project-repository-not-found')
    expect(mocks.repository.upsertBinding).not.toHaveBeenCalled()
  })

  it('rejects an unsafe path without storing a binding', async () => {
    const result = await service.addBinding('org_1', 'prj_1', row.id, {
      kind: 'path',
      repositoryId: 'repo_1',
      locator: '../secret',
      role: 'entry-point',
      evidenceSource: 'repository',
      confidence: 'high',
      verificationState: 'observed',
    })
    expect(result.error?.code).toBe('projects/software-binding-invalid')
    expect(mocks.repository.upsertBinding).not.toHaveBeenCalled()
  })

  it('keys observed PR scopes by repository branch as well as commit SHAs', async () => {
    const common = {
      headRevision: 'head-sha',
      baseRevision: 'base-sha',
      baseBranch: 'main',
      paths: [{ path: 'src/customer.ts', status: 'modified' }],
    }

    await service.recordObservedRunChange('ten_1', 'run_1', 'repo_1', {
      ...common,
      headBranch: 'feature/one',
    })
    await service.recordObservedRunChange('ten_1', 'run_1', 'repo_1', {
      ...common,
      headBranch: 'feature/two',
    })

    const sourceRefs =
      mocks.repository.createRepositoryChangeWithPaths.mock.calls.map(
        (call) => call[1].sourceRef
      )
    expect(sourceRefs).toHaveLength(2)
    expect(sourceRefs[0]).not.toBe(sourceRefs[1])
    expect(sourceRefs[0]).toContain('feature%2Fone')
    expect(sourceRefs[1]).toContain('feature%2Ftwo')
  })
})
