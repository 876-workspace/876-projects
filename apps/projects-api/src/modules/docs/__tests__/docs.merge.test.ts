import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: {
    findRunForReconcile: vi.fn(),
    listRunChanges: vi.fn(),
    lockRunForReconcile: vi.fn(),
    setEntityDocDepth: vi.fn(),
    recordRunDocsOutcome: vi.fn(),
    runInTransaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({})
    ),
  },
  resolver: { resolveDocsImpact: vi.fn() },
  merge: { listDraftsForRun: vi.fn(), updateBindingFingerprint: vi.fn() },
  revisions: { publishRevision: vi.fn() },
  obligations: { listRunObligations: vi.fn() },
  context: { listPagesByEntityIds: vi.fn() },
  generators: { refreshGeneratedSections: vi.fn() },
  reconcile: { evaluateRunDocs: vi.fn() },
  bindings: { listEntityBindings: vi.fn() },
  snapshot: { collectIntegrationOperationsSnapshot: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.resolver.js', () => mocks.resolver)
vi.mock('../docs.merge.repository.js', () => mocks.merge)
vi.mock('../docs.revisions.repository.js', () => mocks.revisions)
vi.mock('../docs.reconcile.repository.js', () => mocks.obligations)
vi.mock('../docs.context.repository.js', () => mocks.context)
vi.mock('../docs.generators.js', () => mocks.generators)
vi.mock('../docs.reconcile.js', () => mocks.reconcile)
vi.mock('../docs.reflex.js', () => ({ finalizeRunDocs: vi.fn() }))
vi.mock('../docs.resolver.repository.js', () => mocks.bindings)
vi.mock('../../integration/integration.snapshot.js', () => mocks.snapshot)

const merge = await import('../docs.merge.js')

function setup() {
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1', key: 'demo' })
  mocks.software.findRunForReconcile.mockResolvedValue({
    id: 'run_1',
    issueId: 'iss_1',
  })
  mocks.software.listRunChanges.mockResolvedValue([
    {
      repositoryId: 'repo_1',
      changedPaths: [{ path: 'apps/live/presence.ts' }],
    },
  ])
  mocks.software.lockRunForReconcile.mockResolvedValue({ id: 'run_1' })
  mocks.resolver.resolveDocsImpact.mockResolvedValue({
    data: {
      obligations: [],
      unmapped: [],
      proposedStubs: [],
      unresolvedFlags: [],
    },
    error: null,
  })
  mocks.merge.listDraftsForRun.mockResolvedValue([
    {
      id: 'drv_1',
      pageId: 'dpg_1',
      sections: [
        { key: 'overview', sectionId: 'dsec_1', version: 4 },
        { key: 'fresh', sectionId: null, version: 1 },
      ],
      page: {
        id: 'dpg_1',
        entityId: 'swent_1',
        sections: [{ id: 'dsec_1', key: 'overview', version: 3 }],
      },
    },
  ])
  mocks.revisions.publishRevision.mockResolvedValue({
    revision: { id: 'drv_1' },
    sections: [],
  })
  mocks.obligations.listRunObligations.mockResolvedValue([
    { id: 'dobl_1', entityId: 'swent_1', state: 'satisfied' },
  ])
  mocks.context.listPagesByEntityIds.mockResolvedValue([
    {
      id: 'dpg_1',
      entityId: 'swent_1',
      sections: [
        { id: 'dsec_g', key: 'reference', owner: 'generated-openapi' },
      ],
    },
  ])
  mocks.snapshot.collectIntegrationOperationsSnapshot.mockReturnValue({
    title: 'Integration API',
    operations: [],
  })
  mocks.generators.refreshGeneratedSections.mockResolvedValue({
    data: {
      refreshed: [{ sectionId: 'dsec_g', version: 2 }],
      skipped: [],
      failed: [],
      warnings: [],
    },
    error: null,
  })
  mocks.bindings.listEntityBindings.mockResolvedValue([
    {
      bindingId: 'swbin_1',
      kind: 'path',
      locator: 'apps/live',
      contractFingerprint: 'fp1:old',
      fingerprintType: 'text',
      fingerprintSource: 'text:blob',
    },
  ])
  mocks.reconcile.evaluateRunDocs.mockResolvedValue({
    counts: { open: 0, satisfied: 1, attested: 0, blocked: 0, waived: 0 },
    health: 'clean',
    evidence: [],
  })
}

beforeEach(() => {
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'merge')
  vi.clearAllMocks()
  setup()
})

const INPUT = {
  runId: 'run_1',
  baseRevision: 'base',
  mergeRevision: 'merge',
  contracts: [
    {
      path: 'apps/live/presence.ts',
      type: 'text',
      fingerprint: 'fp1:new',
      source: 'text:blob',
    },
  ],
}

describe('reconcilePostMerge', () => {
  it('rejects a caller-only merge assertion without provider observation', async () => {
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT)
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.revisions.publishRevision).not.toHaveBeenCalled()
  })
  it('does not replace a locally collected API contract with the hosted integration registry', async () => {
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      {
        id: 'dpg_1',
        key: 'api/reference',
        entityId: 'swent_1',
        sections: [
          { id: 'dsec_g', key: 'openapi', owner: 'generated-openapi' },
        ],
      },
    ])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.generators.refreshGeneratedSections).not.toHaveBeenCalled()
    expect(result.data?.pendingGeneratedSections).toContain('dsec_g')
  })

  it('resolves, promotes, refreshes, verifies, and records health', async () => {
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.resolver.resolveDocsImpact).toHaveBeenCalledWith(
      'org_1',
      'demo',
      expect.objectContaining({
        runId: 'run_1',
        baseRevision: 'base',
        headRevision: 'merge',
        changedPaths: ['apps/live/presence.ts'],
      })
    )
    expect(mocks.revisions.publishRevision).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dpg_1',
      'drv_1',
      expect.objectContaining({ mergeRevision: 'merge' })
    )
    expect(mocks.software.setEntityDocDepth).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'swent_1',
      'documented',
      'dpg_1'
    )
    expect(mocks.generators.refreshGeneratedSections).toHaveBeenCalledWith(
      'org_1',
      'demo',
      expect.objectContaining({ verifiedSha: 'merge' })
    )
    expect(mocks.merge.updateBindingFingerprint).toHaveBeenCalledWith(
      'swbin_1',
      expect.objectContaining({ contractFingerprint: 'fp1:new' })
    )
    expect(mocks.software.recordRunDocsOutcome).toHaveBeenCalledWith(
      expect.anything(),
      'run_1',
      expect.objectContaining({
        docsStatus: 'clean',
        headRevision: 'merge',
      })
    )
    expect(result.data).toMatchObject({
      object: 'projects.docs-merge',
      runId: 'run_1',
      promotedRevisions: ['drv_1'],
      skippedDrafts: [],
      refreshedSections: ['dsec_g'],
      updatedBindings: ['swbin_1'],
      docsHealth: 'clean',
    })
  })

  it('skips conflicted drafts without publishing them', async () => {
    mocks.revisions.publishRevision.mockResolvedValue(null)
    mocks.merge.listDraftsForRun.mockResolvedValue([
      {
        id: 'drv_9',
        pageId: 'dpg_1',
        sections: [{ key: 'overview', sectionId: 'dsec_1', version: 4 }],
        page: {
          id: 'dpg_1',
          sections: [{ id: 'dsec_1', key: 'overview', version: 5 }],
        },
      },
    ])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.revisions.publishRevision).toHaveBeenCalledOnce()
    expect(result.data!.promotedRevisions).toEqual([])
    expect(result.data!.skippedDrafts).toEqual(['drv_9'])
    expect(result.data!.warnings.join(' ')).toContain('no longer promotable')
  })

  it('warns when tool-registry sections lack an MCP snapshot', async () => {
    mocks.context.listPagesByEntityIds.mockResolvedValue([
      {
        id: 'dpg_1',
        entityId: 'swent_1',
        sections: [
          { id: 'dsec_mcp', key: 'tools', owner: 'generated-tool-registry' },
        ],
      },
    ])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.generators.refreshGeneratedSections).not.toHaveBeenCalled()
    expect(result.data!.warnings.join(' ')).toContain('MCP snapshot')
    expect(result.data!.pendingGeneratedSections).toEqual(['dsec_mcp'])
  })

  it('propagates resolver errors before writing anything', async () => {
    mocks.resolver.resolveDocsImpact.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found', message: 'no run' },
    })
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/run-not-found' })
    expect(mocks.revisions.publishRevision).not.toHaveBeenCalled()
    expect(mocks.software.recordRunDocsOutcome).not.toHaveBeenCalled()
  })

  it('returns run-not-found for unknown runs', async () => {
    mocks.software.findRunForReconcile.mockResolvedValue(null)
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT)
    expect(result.error).toMatchObject({ code: 'projects/run-not-found' })
  })

  it('unions server-observed paths with recorded changes per repository', async () => {
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [
        'apps/live/other.ts',
        'apps/live/presence.ts',
        'apps/live/renamed.ts',
      ],
    })
    expect(result.error).toBeNull()
    // Recorded plus observed, deduplicated: an incomplete agent
    // declaration cannot hide Docs impact from the merged diff.
    expect(mocks.resolver.resolveDocsImpact).toHaveBeenCalledWith(
      'org_1',
      'demo',
      expect.objectContaining({
        repositoryId: 'repo_1',
        changedPaths: [
          'apps/live/presence.ts',
          'apps/live/other.ts',
          'apps/live/renamed.ts',
        ],
      })
    )
  })

  it('resolves observed paths when the Run recorded no changes', async () => {
    mocks.software.listRunChanges.mockResolvedValue([])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_9',
      changedPaths: ['apps/live/observed-only.ts'],
    })
    expect(result.error).toBeNull()
    expect(mocks.resolver.resolveDocsImpact).toHaveBeenCalledWith(
      'org_1',
      'demo',
      expect.objectContaining({
        repositoryId: 'repo_9',
        changedPaths: ['apps/live/observed-only.ts'],
      })
    )
  })

  it('ignores an empty observed set and keeps recorded behavior', async () => {
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
    })
    expect(result.error).toBeNull()
    expect(mocks.resolver.resolveDocsImpact).toHaveBeenCalledWith(
      'org_1',
      'demo',
      expect.objectContaining({
        repositoryId: 'repo_1',
        changedPaths: ['apps/live/presence.ts'],
      })
    )
  })
})
