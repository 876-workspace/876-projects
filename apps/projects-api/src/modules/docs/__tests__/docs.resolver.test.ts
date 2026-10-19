import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: {
    listEntityBindings: vi.fn(),
    findOpenObligation: vi.fn(),
    createObligation: vi.fn(),
  },
  software: {
    findEntityById: vi.fn(),
    findEntityByKey: vi.fn(),
    createEntity: vi.fn(),
    upsertPathBinding: vi.fn(),
    linkBindingToEntity: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.resolver.repository.js', () => mocks.repository)
vi.mock('../../software/index.js', () => mocks.software)

const resolver = await import('../docs.resolver.js')

function binding(overrides: Record<string, unknown> = {}) {
  return {
    bindingId: 'swbin_1',
    repositoryId: 'repo_1',
    kind: 'path',
    locator: 'apps/projects-api/src/modules/wiki',
    contractFingerprint: null,
    fingerprintType: null,
    fingerprintSource: null,
    entityId: 'ent_plan',
    role: 'implementation',
    ...overrides,
  }
}

const baseInput = {
  runId: 'imprun_1',
  issueId: 'iss_1',
  repositoryId: 'repo_1',
  baseRevision: 'sha_base',
  headRevision: 'sha_head',
  changedPaths: [] as string[],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.repository.listEntityBindings.mockResolvedValue([
    binding(),
    binding({
      bindingId: 'swbin_2',
      locator: 'apps/projects-api/src/modules/runtime',
      contractFingerprint: 'fp1:stored',
      fingerprintType: 'event-payload',
      entityId: 'ent_live',
    }),
  ])
  mocks.repository.findOpenObligation.mockResolvedValue(null)
  mocks.repository.createObligation.mockImplementation(
    async (data: Record<string, unknown>) => ({
      id: `dobl_${data.tier}`,
      ...data,
    })
  )
  mocks.software.findEntityById.mockImplementation(
    async (_t: string, _p: string, id: string) => ({
      id,
      profile: id === 'ent_live' ? 'service-runtime' : 'generic',
    })
  )
  mocks.software.findEntityByKey.mockResolvedValue(null)
  mocks.software.createEntity.mockImplementation(
    async (data: Record<string, unknown>) => ({
      id: `ent_${data.key}`,
      ...data,
    })
  )
  mocks.software.upsertPathBinding.mockImplementation(async (data: object) => ({
    id: 'swbin_new',
    ...data,
  }))
  mocks.software.linkBindingToEntity.mockImplementation(
    async (data: object) => ({
      id: 'swlink_new',
      ...data,
    })
  )
})

describe('Tier 1 contract impact', () => {
  it('flags moved fingerprints without rewriting the stored value', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'apps/projects-api/src/modules/runtime/runtime.ingest.service.ts',
          type: 'event-payload',
          fingerprint: 'fp1:moved',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({
        entityId: 'ent_live',
        tier: 1,
        impactKind: 'contract-changed',
        created: true,
      }),
    ])
    expect(mocks.repository.createObligation).toHaveBeenCalledWith(
      expect.objectContaining({
        tier: 1,
        sourceFingerprint: 'fp1:moved',
        sourceRevision: 'sha_head',
        modes: ['reference'],
      })
    )
    // The resolver never moves the stored fingerprint; refresh owns that.
    expect(mocks.software.upsertPathBinding).not.toHaveBeenCalled()
  })

  it('stays quiet on matching fingerprints', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'apps/projects-api/src/modules/runtime/runtime.ingest.service.ts',
          type: 'event-payload',
          fingerprint: 'fp1:stored',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations.filter((o) => o.tier === 1)).toEqual([])
  })

  it('creates a proposed stub for unmapped contracts', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'apps/console/src/app/new-area/page.tsx',
          type: 'openapi-operation',
          fingerprint: 'fp1:new',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(mocks.software.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'stub-apps-console-src-app-new-area-page-tsx',
        reviewState: 'proposed',
        origin: 'seed',
      })
    )
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({ tier: 1, impactKind: 'contract-added' }),
    ])
    expect(result.data?.proposedStubs).toEqual([
      expect.objectContaining({ entityId: expect.any(String) }),
    ])
  })
})

describe('Tier 2 binding impact', () => {
  it('maps paths through the deepest binding', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({ locator: 'apps/projects-api/src' }),
      binding({
        bindingId: 'swbin_deep',
        locator: 'apps/projects-api/src/modules/wiki',
      }),
    ])

    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['apps/projects-api/src/modules/wiki/wiki.service.ts'],
    })

    expect(result.data?.obligations.map((o) => o.impactKind)).toEqual([
      'binding-changed',
    ])
  })

  it('creates one obligation per entity no matter the path count', async () => {
    const paths = Array.from(
      { length: 50 },
      (_, index) => `apps/projects-api/src/modules/wiki/file-${index}.ts`
    )
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: paths,
    })

    expect(result.data?.obligations).toHaveLength(1)
    expect(result.data?.obligations[0]).toMatchObject({
      entityId: 'ent_plan',
      tier: 2,
      impactKind: 'binding-changed',
    })
  })

  it('suggests stubs for unmapped paths without writing', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['apps/brand-new/main.ts'],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([])
    expect(result.data?.unmapped).toEqual([
      {
        path: 'apps/brand-new/main.ts',
        proposedStub: expect.objectContaining({
          key: 'stub-apps-brand-new-main-ts',
          kind: 'service',
          entityId: null,
        }),
      },
    ])
    expect(mocks.software.createEntity).not.toHaveBeenCalled()
    expect(mocks.repository.createObligation).not.toHaveBeenCalled()
  })
})

describe('Tier 3 behavioral hints', () => {
  it('maps hints through bindings as advisory obligations', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      behavioralHints: [
        {
          path: 'apps/projects-api/src/modules/runtime/runtime.reconcile.service.ts',
          note: 'Recovery now retries twice.',
        },
      ],
    })

    expect(result.data?.obligations).toEqual([
      expect.objectContaining({ entityId: 'ent_live', tier: 3 }),
    ])
  })

  it('suggests instead of obligating unmapped hints', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      behavioralHints: [{ path: 'tools/scratch.ts', note: 'Changed.' }],
    })

    expect(result.data?.obligations).toEqual([])
    expect(result.data?.unmapped.map((u) => u.path)).toEqual([
      'tools/scratch.ts',
    ])
  })
})

describe('PR #865 cross-check', () => {
  it('flags feature work that resolves no Docs impact', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: [],
      newFeature: true,
      behaviorChange: true,
      applicationEntityId: 'ent_app',
    })

    expect(result.data?.unresolvedFlags).toEqual([
      'new-feature',
      'behavior-change',
    ])
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({
        entityId: 'ent_app',
        tier: 2,
        impactKind: 'unattributed-change',
      }),
    ])
  })

  it('stays silent when the flags accompany real impact', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: Array.from(
        { length: 12 },
        (_, index) => `apps/projects-api/src/modules/runtime/part-${index}.ts`
      ),
      newFeature: true,
      behaviorChange: true,
      applicationEntityId: 'ent_app',
    })

    expect(result.data?.unresolvedFlags).toEqual([])
    expect(
      result.data?.obligations.some(
        (o) => o.impactKind === 'unattributed-change'
      )
    ).toBe(false)
    expect(
      result.data?.obligations.some((o) => o.impactKind === 'binding-changed')
    ).toBe(true)
  })

  it('reports unresolved flags without an anchor instead of obligating', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      newFeature: true,
    })

    expect(result.data?.unresolvedFlags).toEqual(['new-feature'])
    expect(result.data?.obligations).toEqual([])
  })
})

describe('dedupe, dry-run, and validation', () => {
  it('reuses open obligations instead of duplicating', async () => {
    mocks.repository.findOpenObligation.mockResolvedValue({ id: 'dobl_open' })

    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['apps/projects-api/src/modules/wiki/wiki.service.ts'],
    })

    expect(result.data?.obligations).toEqual([
      expect.objectContaining({ id: 'dobl_open', created: false }),
    ])
    expect(mocks.repository.createObligation).not.toHaveBeenCalled()
    expect(result.data?.shadow.deduped).toBe(1)
  })

  it('dry-run computes the full impact without persisting', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: [
        'apps/projects-api/src/modules/wiki/wiki.service.ts',
        'apps/elsewhere/other.ts',
      ],
      contracts: [
        {
          path: 'apps/projects-api/src/modules/runtime/runtime.ingest.service.ts',
          type: 'event-payload',
          fingerprint: 'fp1:moved',
        },
      ],
      dryRun: true,
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations.every((o) => o.id === null)).toBe(true)
    expect(mocks.repository.createObligation).not.toHaveBeenCalled()
    expect(mocks.software.createEntity).not.toHaveBeenCalled()
    expect(result.data?.shadow).toMatchObject({
      wouldCreate: 2,
      unmappedPaths: 1,
      stubsCreated: 0,
    })
  })

  it('rejects non-repository-relative paths', async () => {
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['../escape.ts'],
    })

    expect(result.error?.code).toBe('projects/invalid-request')
  })
})

describe('binding identity, directory scopes, and orphans', () => {
  const operationBinding = () =>
    binding({
      bindingId: 'swbin_op',
      kind: 'http-route',
      locator: 'createSubmission',
      contractFingerprint: 'fp1:stored',
      fingerprintType: 'http-contract',
      entityId: 'ent_http',
    })

  it('matches Tier 1 contracts by identity before any path inference', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({ entityId: 'ent_path' }),
      operationBinding(),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'apps/api/routes/submissions.ts',
          type: 'http-contract',
          fingerprint: 'fp1:moved',
          identity: 'createSubmission',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({
        entityId: 'ent_http',
        tier: 1,
        impactKind: 'contract-changed',
        reason: expect.stringContaining('identity createSubmission'),
      }),
    ])
  })

  it('matches exported symbol identities through symbolName bindings', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({
        bindingId: 'swbin_sym',
        kind: 'symbol',
        locator: 'packages/projects/src/richdoc/textdiff.ts',
        symbolName: 'mergeMarkdownLines',
        contractFingerprint: 'fp1:stored',
        fingerprintType: 'typedoc',
        entityId: 'ent_symbol',
      }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'packages/projects/src/richdoc/textdiff.ts',
          type: 'typedoc',
          fingerprint: 'fp1:changed',
          identity: 'mergeMarkdownLines',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({
        entityId: 'ent_symbol',
        tier: 1,
        impactKind: 'contract-changed',
      }),
    ])
  })

  it('falls back to path matching when no binding carries the identity', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({
        entityId: 'ent_path',
        contractFingerprint: 'fp1:stored',
        fingerprintType: 'http-contract',
      }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      contracts: [
        {
          path: 'apps/projects-api/src/modules/wiki/page.ts',
          type: 'http-contract',
          fingerprint: 'fp1:moved',
          identity: 'unknownOp',
        },
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({ entityId: 'ent_path', tier: 1 }),
    ])
  })

  it('scopes Tier 2 with directory globs across nested segments', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({
        bindingId: 'swbin_glob',
        locator: 'packages/projects/src/richdoc/**',
        entityId: 'ent_richdoc',
      }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: [
        'packages/projects/src/richdoc/textdiff.ts',
        'packages/projects/src/richdoc/internal/render/json.ts',
        'packages/projects/src/runtime/other.ts',
      ],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({ entityId: 'ent_richdoc', tier: 2 }),
    ])
    expect(result.data?.shadow).toMatchObject({ unmappedPaths: 1 })
  })

  it('does not let a star glob cross a whole segment', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({
        bindingId: 'swbin_glob',
        locator: 'packages/*/src',
        entityId: 'ent_richdoc',
      }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['packages/projects/src/one.ts'],
    })

    expect(result.error).toBeNull()
    expect(result.data?.obligations).toEqual([])
    expect(result.data?.shadow).toMatchObject({ unmappedPaths: 1 })
  })

  it('keeps directory bindings reviewable without declaring them empty when a member is deleted', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({ locator: 'src' }),
      binding({ locator: 'src/**', entityId: 'ent_glob' }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      changedPaths: ['src/deleted.ts'],
      deletedPaths: ['src/deleted.ts'],
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.orphanedBindings).toEqual([])
    expect(
      result.data?.obligations.some(
        (item) => item.impactKind === 'binding-changed'
      )
    ).toBe(true)
  })

  it('obligates an orphaned binding when its source is deleted', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({
        entityId: 'ent_plan',
        locator: 'apps/projects-api/src/modules/wiki/page.ts',
      }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      deletedPaths: ['apps/projects-api/src/modules/wiki/page.ts'],
    })

    expect(result.error).toBeNull()
    expect(result.data?.orphanedBindings).toEqual([
      {
        entityId: 'ent_plan',
        locator: 'apps/projects-api/src/modules/wiki/page.ts',
      },
    ])
    expect(result.data?.obligations).toEqual([
      expect.objectContaining({
        entityId: 'ent_plan',
        tier: 2,
        impactKind: 'binding-orphaned',
        reason: expect.stringContaining('retarget or remove'),
      }),
    ])
  })

  it('creates no orphan without a binding under the deleted source', async () => {
    mocks.repository.listEntityBindings.mockResolvedValue([
      binding({ entityId: 'ent_plan' }),
    ])
    const result = await resolver.resolveDocsImpact('org_1', 'prj_1', {
      ...baseInput,
      deletedPaths: ['apps/projects-api/unmapped/deleted.ts'],
    })

    expect(result.error).toBeNull()
    expect(result.data?.orphanedBindings).toEqual([])
    expect(result.data?.obligations).toEqual([])
  })
})
