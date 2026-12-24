import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  delivery: { listProjectRepositories: vi.fn() },
  systemMap: vi.fn(),
  repository: {
    moduleEnabled: vi.fn(),
    getByKey: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    listAll: vi.fn(),
    upsertBinding: vi.fn(),
    createBindingLink: vi.fn(),
    createRelation: vi.fn(),
    markEntityDiscoveryBindingsMissing: vi.fn(),
  },
}))

vi.mock('../tenants/index.js', () => mocks.tenants)
vi.mock('../projects/index.js', () => mocks.projects)
vi.mock('../delivery/index.js', () => mocks.delivery)
vi.mock('./software.repository.js', () => mocks.repository)
vi.mock('./software.system-map.js', () => ({ systemMap: mocks.systemMap }))

const seed = await import('./software.seed.js')

const COMMIT = 'b'.repeat(40)

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'swent_x',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    key: 'x',
    name: 'X',
    aliases: [],
    kind: 'module',
    profile: 'generic',
    summary: null,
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

const input = {
  repositoryId: 'repo_1',
  commit: COMMIT,
  complete: true,
  application: { key: 'acme', name: 'Acme' },
  roots: [],
  entities: [
    {
      key: 'late-fees',
      name: 'Late fees (auto)',
      kind: 'module' as const,
      profile: 'generic' as const,
      path: 'apps/api/src/modules/late-fees',
      sourceKind: 'modules-catalog' as const,
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.repository.moduleEnabled.mockResolvedValue(true)
  mocks.delivery.listProjectRepositories.mockResolvedValue({
    data: [{ repositoryId: 'repo_1' }],
    error: null,
  })
  mocks.repository.getByKey.mockImplementation(
    async (_t: string, _p: string, key: string) =>
      key === 'acme'
        ? row({ id: 'swent_app', key: 'acme', kind: 'application' })
        : null
  )
  mocks.repository.create.mockImplementation(
    async (data: { key: string; name: string }) =>
      row({ id: `swent_${data.key}`, key: data.key, name: data.name })
  )
  mocks.repository.update.mockImplementation(
    async (_t: string, _p: string, id: string, _rev: number, patch: object) =>
      row({ id, ...patch })
  )
  mocks.repository.listAll.mockResolvedValue([])
  mocks.repository.upsertBinding.mockImplementation(async (data: object) => ({
    id: 'swbin_1',
    ...data,
  }))
  mocks.repository.createBindingLink.mockResolvedValue({ id: 'swlink_1' })
  mocks.systemMap.mockResolvedValue({ data: null, error: null })
})

describe('catalog discovery through the structural seed', () => {
  it('creates confirmed entities that carry the commit and path', async () => {
    const result = await seed.seedStructuralMap('org_1', 'prj_1', input)
    expect(result.error).toBeNull()
    const created = mocks.repository.create.mock.calls.find(
      ([data]) => data.key === 'late-fees'
    )![0]
    expect(created.verificationState).toBe('confirmed')
    expect(created.attributes.catalogDiscovery).toMatchObject({
      state: 'current',
      path: 'apps/api/src/modules/late-fees',
      commit: COMMIT,
    })
    expect(mocks.repository.createBindingLink.mock.calls[0]![0]).toMatchObject({
      observedRevision: COMMIT,
      freshness: 'current',
    })
    expect(mocks.systemMap).toHaveBeenCalled()
  })

  it("never overwrites a person's name or summary on an existing entity", async () => {
    mocks.repository.getByKey.mockImplementation(
      async (_t: string, _p: string, key: string) =>
        key === 'acme'
          ? row({ id: 'swent_app', key: 'acme', kind: 'application' })
          : row({
              id: 'swent_lf',
              key: 'late-fees',
              name: 'Late fees',
              summary: 'Written by the owner.',
            })
    )
    await seed.seedStructuralMap('org_1', 'prj_1', input)
    expect(mocks.repository.create).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: 'late-fees' })
    )
    for (const call of mocks.repository.update.mock.calls) {
      expect(call[4]).not.toHaveProperty('name')
      expect(call[4]).not.toHaveProperty('summary')
    }
  })

  it('marks an entity whose source disappeared as missing and keeps its words', async () => {
    mocks.repository.listAll.mockResolvedValue([
      row({
        id: 'swent_old',
        key: 'old-module',
        name: 'Old module',
        summary: 'People wrote this.',
        attributes: {
          catalogDiscovery: {
            state: 'current',
            path: 'apps/api/src/modules/old',
            commit: 'c'.repeat(40),
            sourceKind: 'modules-catalog' as const,
            repositoryId: 'repo_1',
          },
        },
      }),
      row({
        id: 'swent_other_repo',
        key: 'other-repo-module',
        attributes: {
          catalogDiscovery: {
            state: 'current',
            path: 'x',
            commit: null,
            sourceKind: 'modules-catalog' as const,
            repositoryId: 'repo_2',
          },
        },
      }),
    ])
    const result = await seed.seedStructuralMap('org_1', 'prj_1', input)
    expect(result.data?.missing.map((item) => item.id)).toEqual(['swent_old'])
    const [, , id, , patch] = mocks.repository.update.mock.calls.find(
      ([, , entityId]) => entityId === 'swent_old'
    )!
    expect(id).toBe('swent_old')
    expect(patch).not.toHaveProperty('name')
    expect(patch).not.toHaveProperty('summary')
    expect(patch.attributes.catalogDiscovery).toMatchObject({
      state: 'missing',
      missingAtCommit: COMMIT,
    })
    expect(
      mocks.repository.markEntityDiscoveryBindingsMissing
    ).toHaveBeenCalledTimes(1)
  })
})
