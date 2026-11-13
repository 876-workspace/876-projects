import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  delivery: { listProjectRepositories: vi.fn() },
  repository: {
    moduleEnabled: vi.fn(),
    getByKey: vi.fn(),
    create: vi.fn(),
    upsertBinding: vi.fn(),
    createBindingLink: vi.fn(),
  },
}))

vi.mock('../tenants/index.js', () => mocks.tenants)
vi.mock('../projects/index.js', () => mocks.projects)
vi.mock('../delivery/index.js', () => mocks.delivery)
vi.mock('./software.repository.js', () => mocks.repository)

const seed = await import('./software.seed.js')
const { planInit } = await import('../docs/docs.init.js')

function entityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'swent_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    key: 'seed-app-apps-console',
    name: 'Console',
    aliases: [],
    kind: 'service',
    profile: 'service-runtime',
    summary: null,
    lifecycle: 'active',
    docDepth: 'stub',
    reviewState: 'proposed',
    origin: 'seed',
    evidenceSource: 'repository',
    confidence: 'medium',
    verificationState: 'inferred',
    parentEntityId: 'swent_app',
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

const seedInput = {
  repositoryId: 'repo_1',
  application: { key: 'acme-app', name: 'Acme' },
  roots: [
    { path: 'apps/console', rootKind: 'app' as const, name: 'Console' },
    { path: 'packages/ui', rootKind: 'package' as const, name: 'UI kit' },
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
  mocks.repository.getByKey.mockResolvedValue(null)
  mocks.repository.create.mockImplementation(
    async (input: {
      key: string
      name: string
      kind: string
      profile: string
      summary: string | null
      parentEntityId: string | null
    }) =>
      entityRow({
        id: `swent_${input.key}`,
        key: input.key,
        name: input.name,
        kind: input.kind,
        profile: input.profile,
        summary: input.summary,
        parentEntityId: input.parentEntityId,
      })
  )
  mocks.repository.upsertBinding.mockImplementation(async (input: object) => ({
    id: 'swbin_1',
    ...input,
  }))
  mocks.repository.createBindingLink.mockImplementation(
    async (input: object) => ({
      id: 'swlink_1',
      ...input,
    })
  )
})

describe('seedStructuralMap', () => {
  it('agrees with docs init for package and service roots', async () => {
    const roots = [
      { path: 'packages/client', rootKind: 'package' as const, name: 'Client' },
      { path: 'apps/api', rootKind: 'service' as const, name: 'API' },
    ]
    const result = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      roots,
    })
    const plan = planInit({
      profile: {
        classifiedAt: '2026-11-13T00:00:00Z',
        detectorVersion: 'test',
        containers: [
          {
            path: roots[0]!.path,
            name: 'Client',
            type: 'library-sdk',
            prototype: false,
            signals: [],
          },
          {
            path: roots[1]!.path,
            name: 'API',
            type: 'service-api',
            prototype: false,
            signals: [],
          },
        ],
      },
    })
    expect(result.error).toBeNull()
    expect(
      result.data?.created.map(({ kind, profile }) => ({ kind, profile }))
    ).toEqual(plan.entities.map(({ kind, profile }) => ({ kind, profile })))
  })
  it('seeds local roots without a repository or provider lookup', async () => {
    const local = { ...seedInput, repositoryId: undefined }
    const result = await seed.seedStructuralMap('org_1', 'prj_1', local)
    expect(result.error).toBeNull()
    expect(result.data?.bindingsEnsured).toBe(2)
    expect(mocks.delivery.listProjectRepositories).not.toHaveBeenCalled()
    expect(mocks.repository.upsertBinding.mock.calls[0]?.[0]).toMatchObject({
      repositoryId: null,
      kind: 'path',
      locator: 'apps/console',
    })
  })

  it('does not share local path bindings between Projects in one tenant', async () => {
    const local = { ...seedInput, repositoryId: null }
    await seed.seedStructuralMap('org_1', 'prj_1', local)
    const first = mocks.repository.upsertBinding.mock.calls[0]?.[0].identityKey
    mocks.repository.upsertBinding.mockClear()
    mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_2' })
    await seed.seedStructuralMap('org_1', 'prj_2', local)
    expect(
      mocks.repository.upsertBinding.mock.calls[0]?.[0].identityKey
    ).not.toBe(first)
  })

  it('creates the application anchor, proposed stubs, and root bindings', async () => {
    const result = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)

    expect(result.error).toBeNull()
    expect(result.data?.application.key).toBe('acme-app')
    expect(result.data?.application.kind).toBe('application')
    expect(result.data?.created.map((entity) => entity.key)).toEqual([
      'seed-app-apps-console',
      'seed-package-packages-ui',
    ])
    expect(result.data?.existing).toEqual([])
    expect(result.data?.bindingsEnsured).toBe(2)

    const stub = mocks.repository.create.mock.calls.find(
      ([input]: Array<{ key: string }>) => input.key === 'seed-app-apps-console'
    )?.[0]
    expect(stub).toMatchObject({
      kind: 'application',
      profile: 'product-feature',
      docDepth: 'stub',
      reviewState: 'proposed',
      origin: 'seed',
      evidenceSource: 'repository',
      parentEntityId: 'swent_acme-app',
    })
    const link = mocks.repository.createBindingLink.mock.calls[0]?.[0]
    expect(link).toMatchObject({
      ownerType: 'software-entity',
      role: 'implementation',
      evidenceSource: 'repository',
    })
    expect(mocks.repository.upsertBinding.mock.calls[0]?.[0]).toMatchObject({
      repositoryId: 'repo_1',
      kind: 'path',
      locator: 'apps/console',
    })
  })

  it('uses the application anchor for an app root at its path', async () => {
    const result = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      application: { ...seedInput.application, path: 'apps/console' },
      roots: [seedInput.roots[0]!],
    })
    expect(result.error).toBeNull()
    expect(result.data?.created).toEqual([])
    expect(result.data?.existing.map((entity) => entity.key)).toEqual([
      'acme-app',
    ])
    expect(mocks.repository.create).toHaveBeenCalledTimes(1)
    expect(mocks.repository.createBindingLink).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'swent_acme-app' })
    )
  })

  it('reuses the anchor and stubs without overwriting on re-runs', async () => {
    const anchor = entityRow({
      id: 'swent_app',
      key: 'acme-app',
      kind: 'application',
      reviewState: 'accepted',
    })
    const stub = entityRow({ reviewState: 'accepted', name: 'Renamed' })
    mocks.repository.getByKey.mockImplementation(
      async (_tenant: string, _project: string, key: string) => {
        if (key === 'acme-app') return anchor
        if (key === 'seed-app-apps-console') return stub
        return null
      }
    )

    const result = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)

    expect(result.error).toBeNull()
    expect(result.data?.created.map((entity) => entity.key)).toEqual([
      'seed-package-packages-ui',
    ])
    expect(result.data?.existing.map((entity) => entity.key)).toEqual([
      'seed-app-apps-console',
    ])
    // The accepted stub keeps its reviewed name; the seed never overwrites.
    expect(result.data?.existing[0]?.name).toBe('Renamed')
    expect(
      mocks.repository.create.mock.calls.some(
        ([input]: Array<{ key: string }>) =>
          input.key === 'seed-app-apps-console'
      )
    ).toBe(false)
  })

  it('honors caller kind and profile overrides', async () => {
    const result = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      roots: [
        {
          path: 'apps/console',
          rootKind: 'app',
          name: 'Console',
          kind: 'ui-surface',
          profile: 'ui-surface',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(
      mocks.repository.create.mock.calls.find(
        ([input]: Array<{ key: string }>) =>
          input.key === 'seed-app-apps-console'
      )?.[0]
    ).toMatchObject({ kind: 'ui-surface', profile: 'ui-surface' })
  })

  it('rejects roots that derive the same entity key', async () => {
    const result = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      roots: [
        { path: 'apps/console', rootKind: 'app', name: 'A' },
        { path: 'apps-Console', rootKind: 'app', name: 'B' },
      ],
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('rejects non-repository-relative and deep paths', async () => {
    const upward = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      roots: [{ path: '../escape', rootKind: 'app', name: 'A' }],
    })
    expect(upward.error?.code).toBe('projects/invalid-request')

    const deep = await seed.seedStructuralMap('org_1', 'prj_1', {
      ...seedInput,
      roots: [
        {
          path: 'a/b/c/d/e/f/g/h/i',
          rootKind: 'package',
          name: 'Deep',
        },
      ],
    })
    expect(deep.error?.code).toBe('projects/invalid-request')
    expect(mocks.repository.create).not.toHaveBeenCalled()
  })

  it('rejects an application key that already names another kind', async () => {
    mocks.repository.getByKey.mockImplementation(
      async (_tenant: string, _project: string, key: string) =>
        key === 'acme-app' ? entityRow({ key, kind: 'service' }) : null
    )

    const result = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/software-entity-conflict')
  })

  it('requires a repository linked to the project', async () => {
    mocks.delivery.listProjectRepositories.mockResolvedValue({
      data: [{ repositoryId: 'repo_other' }],
      error: null,
    })

    const result = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/project-repository-not-found')
  })

  it('propagates scope failures before touching the seed', async () => {
    mocks.tenants.resolveTenant.mockResolvedValue(null)
    const missing = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)
    expect(missing.error?.code).toBe('projects/tenant-not-found')

    mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    mocks.repository.moduleEnabled.mockResolvedValue(false)
    const disabled = await seed.seedStructuralMap('org_1', 'prj_1', seedInput)
    expect(disabled.error?.code).toBe('projects/software-disabled')
    expect(mocks.repository.create).not.toHaveBeenCalled()
  })
})
