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
  merge: {
    listRunEntityIds: vi.fn(),
    listDraftsForRun: vi.fn(),
    updateBindingFingerprint: vi.fn(),
    reconcileUnitPages: vi.fn(),
    markPageSectionsStale: vi.fn(),
  },
  entities: { outdatedDrafts: vi.fn(async () => new Set<string>()) },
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
vi.mock('../docs.merge.repository.js', () => mocks.merge)
vi.mock('../docs.requirements.entities.js', () => mocks.entities)
vi.mock('../docs.revisions.repository.js', () => mocks.revisions)
vi.mock('../docs.context.repository.js', () => mocks.context)
vi.mock('../docs.generators.js', () => mocks.generators)
vi.mock('../docs.reconcile.js', () => mocks.reconcile)
vi.mock('../docs.resolver.repository.js', () => mocks.bindings)
vi.mock('../../integration/integration.snapshot.js', () => mocks.snapshot)

const merge = await import('../docs.merge.js')

function setup() {
  mocks.merge.listRunEntityIds.mockResolvedValue(['swent_1'])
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
    units: { covered: 1, missing: [], stale: [] },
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
  it('uses the Netlify commit revision for generators', async () => {
    vi.stubEnv('COMMIT_REF', 'merge')
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '')
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.generators.refreshGeneratedSections).toHaveBeenCalled()
    vi.unstubAllEnvs()
  })
  it('passes trusted deletions and renamed-away paths to unit reconciliation when revision matches', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        source: 'github-pr',
        invalidatedAt: null,
        headRevision: 'merge',
        changedPaths: [
          { path: 'old.ts', status: 'deleted' },
          { path: 'new.ts', oldPath: 'renamed.ts', status: 'renamed' },
        ],
      },
    ])
    await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(mocks.merge.reconcileUnitPages).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['swent_1'],
      ['old.ts', 'new.ts', 'renamed.ts'],
      ['old.ts', 'renamed.ts'],
      'merge',
      expect.any(Number)
    )
  })
  it('marks unit pages stale when webhook payload has a removed or renamed file and verified when only modified', async () => {
    await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [
        { path: 'removed.ts', status: 'removed' },
        {
          path: 'after.ts',
          status: 'renamed',
          previousPath: 'before.ts',
        },
      ],
      defaultBranch: true,
    })
    expect(mocks.merge.reconcileUnitPages).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['swent_1'],
      ['apps/live/presence.ts', 'removed.ts', 'after.ts', 'before.ts'],
      ['removed.ts', 'before.ts'],
      'merge',
      expect.any(Number)
    )

    mocks.merge.reconcileUnitPages.mockClear()
    await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [{ path: 'apps/live/presence.ts', status: 'modified' }],
      defaultBranch: true,
    })
    expect(mocks.merge.reconcileUnitPages).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['swent_1'],
      ['apps/live/presence.ts'],
      [],
      'merge',
      expect.any(Number)
    )
  })
  it('skips unit verification and warns when stored change evidence has a mismatched revision', async () => {
    mocks.software.listRunChanges.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        source: 'github-pr',
        invalidatedAt: null,
        headRevision: 'stale-sha',
        changedPaths: [{ path: 'apps/live/presence.ts', status: 'modified' }],
      },
    ])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [{ path: 'apps/live/presence.ts', status: 'modified' }],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.merge.reconcileUnitPages).not.toHaveBeenCalled()
    expect(result.data?.warnings.join(' ')).toContain(
      'Skipped unit verification'
    )
  })
  it('keeps the old path-string caller working', async () => {
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: ['apps/live/presence.ts', 'apps/live/extra.ts'],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.merge.reconcileUnitPages).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['swent_1'],
      ['apps/live/presence.ts', 'apps/live/extra.ts'],
      [],
      'merge',
      expect.any(Number)
    )
  })
  it('never promotes a revision awaiting human approval', async () => {
    mocks.merge.listDraftsForRun.mockResolvedValue([
      {
        id: 'pending',
        pageId: 'page',
        awaitingApproval: true,
        page: { entityId: null, sections: [] },
      },
    ])
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.revisions.publishRevision).not.toHaveBeenCalled()
    expect(result.data?.promotedRevisions).toEqual([])
  })
  it('promotes a Run draft written by a propose-only worker after merge', async () => {
    // The shape a draft-only docs.write leaves behind (D09): state draft,
    // runId set from the worker's execution, not awaiting approval.
    mocks.merge.listDraftsForRun.mockResolvedValue([
      {
        id: 'drv_worker',
        pageId: 'dpg_worker',
        state: 'draft',
        runId: 'run_1',
        executionId: 'exec_impl',
        awaitingApproval: false,
        sections: [{ key: 'overview', sectionId: null, version: 1 }],
        page: { id: 'dpg_worker', entityId: null, sections: [] },
      },
    ])
    mocks.revisions.publishRevision.mockResolvedValue({
      revision: { id: 'drv_worker' },
      sections: [],
    })
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.merge.listDraftsForRun).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'run_1'
    )
    expect(mocks.revisions.publishRevision).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'dpg_worker',
      'drv_worker',
      expect.objectContaining({ mergeRevision: 'merge' })
    )
    expect(result.data?.promotedRevisions).toEqual(['drv_worker'])
  })
  it('marks a draft outdated instead of promoting it when its contract changed before the merge', async () => {
    mocks.merge.listDraftsForRun.mockResolvedValue([
      {
        id: 'drv_old',
        pageId: 'dpg_method',
        state: 'draft',
        runId: 'run_1',
        awaitingApproval: false,
        createdAt: 100n,
        sections: [],
        page: {
          id: 'dpg_method',
          entityId: null,
          unitKey: 'sdk-method:packages/sdk/issues.create',
          sections: [],
        },
      },
    ])
    mocks.entities.outdatedDrafts.mockResolvedValueOnce(new Set(['drv_old']))
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT, {
      repositoryId: 'repo_1',
      changedPaths: [],
      defaultBranch: true,
    })
    expect(result.error).toBeNull()
    expect(mocks.revisions.publishRevision).not.toHaveBeenCalled()
    expect(mocks.merge.markPageSectionsStale).toHaveBeenCalledWith(
      'ten_1',
      'dpg_method'
    )
    expect(result.data?.outdatedDrafts).toEqual(['drv_old'])
    expect(result.data?.promotedRevisions).toEqual([])
  })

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

  it('returns run-not-found for unknown runs', async () => {
    mocks.software.findRunForReconcile.mockResolvedValue(null)
    const result = await merge.reconcilePostMerge('org_1', 'demo', INPUT)
    expect(result.error).toMatchObject({ code: 'projects/run-not-found' })
  })
})
