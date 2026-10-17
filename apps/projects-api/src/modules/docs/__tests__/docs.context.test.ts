import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  resolver: { resolveDocsImpact: vi.fn() },
  software: { findEntityById: vi.fn() },
  repository: {
    listPagesByEntityIds: vi.fn(),
    listOpenObligationsForRun: vi.fn(),
    listDraftsForRunPages: vi.fn(),
    listBindingsForEntities: vi.fn(),
  },
  coverage: {
    getProjectDocsCoverage: vi.fn(),
    summarizeCoverageForContext: vi.fn((value: unknown) => value),
  },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.resolver.js', () => mocks.resolver)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.context.repository.js', () => mocks.repository)
vi.mock('../docs.coverage.js', () => mocks.coverage)

const context = await import('../docs.context.js')

function setup() {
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
