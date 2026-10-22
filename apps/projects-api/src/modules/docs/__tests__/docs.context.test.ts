import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  resolver: { resolveDocsImpact: vi.fn() },
  software: {
    findEntityById: vi.fn(),
    findRunForReconcile: vi.fn(),
    listRunChanges: vi.fn(),
  },
  repository: {
    listPagesByEntityIds: vi.fn(),
    listCoveredPages: vi.fn(),
    listOpenObligationsForRun: vi.fn(),
    listDraftsForRunPages: vi.fn(),
    listBindingsForEntities: vi.fn(),
  },
  coverage: {
    getProjectDocsCoverage: vi.fn(),
    summarizeCoverageForContext: vi.fn((value: unknown) => value),
  },
  refreshRunChangeSet: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.resolver.js', () => mocks.resolver)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.context.repository.js', () => mocks.repository)
vi.mock('../docs.coverage.js', () => mocks.coverage)
vi.mock('../../external-work-items/index.js', () => ({
  refreshRunChangeSet: mocks.refreshRunChangeSet,
}))

const context = await import('../docs.context.js')

function setup() {
  mocks.refreshRunChangeSet.mockResolvedValue({ warning: null })
  mocks.software.findRunForReconcile.mockResolvedValue({ id: 'run_1' })
  mocks.software.listRunChanges.mockResolvedValue([])
  mocks.repository.listCoveredPages.mockResolvedValue([])
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({
    id: 'prj_1',
    key: 'demo',
  })
  mocks.resolver.resolveDocsImpact.mockResolvedValue({
    data: {
      obligations: [
        {
          entityId: 'swent_1',
          tier: 2,
          impactKind: 'binding',
          reason: 'binding hit',
        },
      ],
      proposedStubs: [
        {
          key: 'new-area',
          name: 'New Area',
          kind: 'area',
          profile: 'generic',
          path: 'apps/new',
        },
      ],
      unmapped: [{ path: 'scripts/one-off.sh' }],
      unresolvedFlags: ['new-feature'],
    },
    error: null,
  })
  mocks.software.findEntityById.mockResolvedValue({
    id: 'swent_1',
    key: 'live-presence',
    name: 'Presence',
    kind: 'service',
    profile: 'service-runtime',
  })
  mocks.repository.listPagesByEntityIds.mockResolvedValue([
    {
      id: 'docpg_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'live-presence',
      title: 'Presence',
      summary: null,
      entityId: 'swent_1',
      mode: 'explanation',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: 1,
      publishedRevisionId: 'docrev_pub',
      createdAt: 1n,
      updatedAt: 2n,
      sections: [
        {
          id: 'docsec_1',
          tenantId: 'ten_1',
          projectId: 'prj_1',
          pageId: 'docpg_1',
          key: 'overview',
          title: 'Overview',
          order: 1,
          owner: 'authored',
          bodyMarkdown: 'Presence tracks live agents.',
          sourceFingerprint: 'fp1:text:abc',
          verifiedRevision: 'sha1',
          verifiedAt: 5n,
          visibility: 'internal',
          version: 3,
          createdAt: 1n,
          updatedAt: 2n,
        },
      ],
    },
  ])
  mocks.repository.listOpenObligationsForRun.mockResolvedValue([
    {
      id: 'docobl_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      runId: 'run_1',
      issueId: null,
      entityId: 'swent_1',
      pageId: 'docpg_1',
      tier: 2,
      impactKind: 'binding',
      sectionKeys: ['overview'],
      modes: ['explanation'],
      audiences: ['developer'],
      sourceRevision: 'sha2',
      sourceFingerprint: 'fp1:text:def',
      state: 'open',
      reason: 'binding hit',
      createdAt: 3n,
      resolvedAt: null,
    },
  ])
  mocks.repository.listDraftsForRunPages.mockResolvedValue([
    { id: 'docrev_1', pageId: 'docpg_1' },
  ])
  mocks.repository.listBindingsForEntities.mockResolvedValue([
    {
      entityId: 'swent_1',
      locator: 'text:blob',
      type: 'text',
      fingerprint: 'fp1:text:def',
    },
  ])
  mocks.coverage.getProjectDocsCoverage.mockResolvedValue({
    counts: {
      total: 1,
      'needs-review': 0,
      'possibly-stale': 0,
      stub: 1,
      outline: 0,
      documented: 0,
    },
    next: [],
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  setup()
})

describe('readDocsContext', () => {
  it('refreshes an aged cache when no current head is known, retaining all paths on failure', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        source: 'github-pr',
        repositoryId: 'repo_1',
        baseRevision: 'base',
        headRevision: 'old',
        observedAt: 1n,
        truncated: false,
        changedPaths: [{ path: 'known.ts', oldPath: null }],
      },
    ])
    mocks.software.findRunForReconcile.mockResolvedValue({
      id: 'run_1',
      headRevision: null,
    })
    mocks.refreshRunChangeSet.mockResolvedValue({ warning: 'Provider timeout' })
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      changedPaths: ['hint.ts'],
    })
    expect(mocks.refreshRunChangeSet).toHaveBeenCalledOnce()
    expect(result.data!.changeScope.changedPaths).toEqual([
      'known.ts',
      'hint.ts',
    ])
    expect(result.data!.changeScope.warnings).toEqual([
      'Provider timeout',
      expect.stringContaining('cached VCS observation is stale'),
    ])
  })
  it('uses a fresh trusted cache without fetching GitHub', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        source: 'github-pr',
        repositoryId: 'repo_1',
        baseRevision: 'base',
        headRevision: 'head',
        observedAt: 123n,
        truncated: false,
        changedPaths: [{ path: 'server.ts', oldPath: null }],
      },
    ])
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      repositoryId: 'repo_1',
      headRevision: 'head',
      changedPaths: ['working-tree.ts'],
    })
    expect(mocks.refreshRunChangeSet).not.toHaveBeenCalled()
    expect(result.data!.changeScope.source).toBe('github-pr')
    expect(result.data!.changeScope.changedPaths).toEqual([
      'server.ts',
      'working-tree.ts',
    ])
  })
  it('refreshes invalidated branch observations and retains their paths as scope', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        source: 'github-pr',
        repositoryId: 'repo_1',
        baseRevision: 'base',
        headRevision: 'head-before-push',
        observedAt: 123n,
        invalidatedAt: BigInt(Math.floor(Date.now() / 1000)),
        truncated: false,
        changedPaths: [{ path: 'known.ts', oldPath: null }],
      },
    ])
    mocks.software.findRunForReconcile.mockResolvedValue({
      id: 'run_1',
      headRevision: null,
    })
    mocks.refreshRunChangeSet.mockResolvedValue({ warning: 'Provider timeout' })
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      changedPaths: ['hint.ts'],
    })
    expect(mocks.refreshRunChangeSet).toHaveBeenCalledOnce()
    expect(result.data!.changeScope.changedPaths).toEqual([
      'known.ts',
      'hint.ts',
    ])
    expect(result.data!.changeScope.warnings).toEqual([
      'Provider timeout',
      expect.stringContaining('invalidated by a branch update'),
    ])
    expect(result.data!.changeScope.headRevision).toBeNull()
  })
  it('reports a failed refresh without dropping known scope or caller hints', async () => {
    mocks.refreshRunChangeSet.mockResolvedValue({
      warning: 'PR scope refresh timed out',
    })
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      changedPaths: ['working-tree.ts'],
    })
    expect(result.data!.changeScope.changedPaths).toEqual(['working-tree.ts'])
    expect(result.data!.changeScope.warnings).toContain(
      'PR scope refresh timed out'
    )
  })
  it('warns when the trusted observation itself was truncated by the provider', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        source: 'github-pr',
        repositoryId: 'repo_1',
        baseRevision: 'base',
        headRevision: 'head',
        observedAt: 123n,
        truncated: true,
        changedPaths: [{ path: 'visible.ts', oldPath: null }],
      },
    ])
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      repositoryId: 'repo_1',
      headRevision: 'head',
      changedPaths: [],
    })
    expect(result.data!.changeScope.warnings).toEqual([
      expect.stringContaining('truncated'),
    ])
    expect(result.data!.changeScope.changedPaths).toEqual(['visible.ts'])
  })
  it('unions server paths with caller hints, preserving rename sources and reporting omissions', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        baseRevision: 'base',
        headRevision: 'head',
        observedAt: 123n,
        truncated: false,
        changedPaths: [
          { path: 'a.ts', oldPath: null },
          { path: 'b.ts', oldPath: 'old-b.ts' },
        ],
      },
    ])
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      changedPaths: ['a.ts', 'uncommitted.ts'],
    })
    expect(result.data!.changeScope).toEqual({
      changedPaths: ['a.ts', 'b.ts', 'old-b.ts', 'uncommitted.ts'],
      contracts: [],
      baseRevision: 'base',
      headRevision: 'head',
      source: 'recorded-run',
      observedAt: 123,
      serverOnlyPaths: ['b.ts', 'old-b.ts'],
      warnings: [
        'Recorded Run paths are stored declarations, not trusted VCS observations.',
      ],
    })
    expect(
      mocks.resolver.resolveDocsImpact.mock.calls[0]![2].changedPaths
    ).toEqual(result.data!.changeScope.changedPaths)
  })

  it('keeps path scope across repositories without claiming one repository head', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        source: 'github-pr',
        repositoryId: 'repo_1',
        baseRevision: 'base-one',
        headRevision: 'head-one',
        observedAt: 123n,
        invalidatedAt: null,
        truncated: false,
        changedPaths: [{ path: 'one.ts', oldPath: null }],
      },
      {
        source: 'github-pr',
        repositoryId: 'repo_2',
        baseRevision: 'base-two',
        headRevision: 'head-two',
        observedAt: 124n,
        invalidatedAt: null,
        truncated: false,
        changedPaths: [{ path: 'two.ts', oldPath: null }],
      },
    ])
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'run_1',
      changedPaths: [],
    })
    expect(result.data!.changeScope).toMatchObject({
      changedPaths: ['one.ts', 'two.ts'],
      baseRevision: null,
      headRevision: null,
      source: 'github-pr',
      warnings: [
        expect.stringContaining('Run spans repositories'),
        expect.stringContaining('cached VCS observation is stale'),
      ],
    })
    expect(mocks.refreshRunChangeSet).toHaveBeenCalledWith(
      'ten_1',
      'run_1',
      undefined
    )
  })

  it('rejects a Run outside the project before reading its change set', async () => {
    mocks.software.findRunForReconcile.mockResolvedValue(null)
    const result = await context.readDocsContext('org_1', 'demo', {
      runId: 'other',
      changedPaths: [],
    })
    expect(result.error?.code).toBe('projects/run-not-found')
    expect(mocks.software.listRunChanges).not.toHaveBeenCalled()
  })
  it('aggregates scope, entities, stubs, pages, obligations, drafts, and fingerprints', async () => {
    const result = await context.readDocsContext('org_1', 'demo', {
      changedPaths: ['apps/live/presence.ts'],
      runId: 'run_1',
    })
    expect(result.error).toBeNull()
    const data = result.data!
    expect(data.object).toBe('projects.docs-context')
    expect(data.changeScope.changedPaths).toEqual(['apps/live/presence.ts'])
    expect(data.entities.map((e) => e.id)).toEqual(['swent_1'])
    expect(data.proposedStubs.map((s) => s.key)).toEqual(['new-area'])
    expect(data.unmappedPaths).toEqual(['scripts/one-off.sh'])
    expect(data.pages).toHaveLength(1)
    expect(data.pages[0]!.page.id).toBe('docpg_1')
    expect(data.pages[0]!.sections.map((s) => s.id)).toEqual(['docsec_1'])
    expect(data.pages[0]!.draftRevisionId).toBe('docrev_1')
    expect(data.obligations.map((o) => o.id)).toEqual(['docobl_1'])
    expect(data.obligations[0]!.createdAt).toBe(3)
    expect(data.computedObligations).toHaveLength(1)
    expect(data.fingerprints).toHaveLength(1)
    expect(data.generatorsAvailable).toEqual([
      'error-catalog',
      'mcp-tool-registry',
      'openapi',
      'typedoc',
      'cli',
      'config',
      'schema',
      'job-registry',
      'storybook',
    ])
    expect(data.unresolvedFlags).toEqual(['new-feature'])
  })

  it('invokes the resolver in dry-run mode and forwards input fields', async () => {
    await context.readDocsContext('org_1', 'demo', {
      changedPaths: ['a.ts'],
      runId: 'run_9',
      baseRevision: 'base',
      headRevision: 'head',
      newFeature: true,
    })
    const call = mocks.resolver.resolveDocsImpact.mock.calls[0]!
    expect(call[0]).toBe('org_1')
    expect(call[1]).toBe('demo')
    expect(call[2]).toMatchObject({
      runId: 'run_9',
      baseRevision: 'base',
      headRevision: 'head',
      changedPaths: ['a.ts'],
      newFeature: true,
      dryRun: true,
    })
  })

  it('propagates resolver errors without querying Docs state', async () => {
    mocks.resolver.resolveDocsImpact.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found', message: 'no run' },
    })
    const result = await context.readDocsContext('org_1', 'demo', {
      changedPaths: ['a.ts'],
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/run-not-found' })
    expect(mocks.repository.listPagesByEntityIds).not.toHaveBeenCalled()
  })

  it('skips persisted obligation and draft reads without a runId', async () => {
    const result = await context.readDocsContext('org_1', 'demo', {
      changedPaths: ['a.ts'],
    })
    expect(result.error).toBeNull()
    expect(mocks.repository.listOpenObligationsForRun).not.toHaveBeenCalled()
    expect(mocks.repository.listDraftsForRunPages).not.toHaveBeenCalled()
    expect(result.data!.obligations).toEqual([])
    expect(result.data!.pages[0]!.draftRevisionId).toBeNull()
  })

  it('drops entities that no longer resolve', async () => {
    mocks.software.findEntityById.mockResolvedValue(null)
    const result = await context.readDocsContext('org_1', 'demo', {
      changedPaths: ['a.ts'],
    })
    expect(result.data!.entities).toEqual([])
    expect(result.data!.computedObligations).toHaveLength(1)
  })
})
