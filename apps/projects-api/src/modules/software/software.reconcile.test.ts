import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  findReconcileRun: vi.fn(),
  lockReconcileRun: vi.fn(),
  findReconcileExecution: vi.fn(),
  findProjectRepositoryLink: vi.fn(),
  resolveEntityReference: vi.fn(),
  findPriorRepositoryChange: vi.fn(),
  findTransactionRepositoryChange: vi.fn(),
  createRepositoryChangeWithPaths: vi.fn(),
  findBindingLinksForChangedPath: vi.fn(),
  markBindingLinkStale: vi.fn(),
  movePathBinding: vi.fn(),
  touchRepositoryObserved: vi.fn(),
  listRunRepositoryChangesForTransaction: vi.fn(),
  listRunRepositoryChanges: vi.fn(),
  withTransaction: vi.fn(),
  upsertRunEntityLink: vi.fn(),
  findBindingLinksByLocator: vi.fn(),
  markBindingLinkVerified: vi.fn(),
  updateRunDocs: vi.fn(),
  countStaleBindingsForEntities: vi.fn(),
  resolveDocsImpact: vi.fn(),
  evaluateRunDocs: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('./software.repository.js', () => ({
  findReconcileRun: mocks.findReconcileRun,
  lockReconcileRun: mocks.lockReconcileRun,
  findReconcileExecution: mocks.findReconcileExecution,
  findProjectRepositoryLink: mocks.findProjectRepositoryLink,
  resolveEntityReference: mocks.resolveEntityReference,
  findPriorRepositoryChange: mocks.findPriorRepositoryChange,
  findTransactionRepositoryChange: mocks.findTransactionRepositoryChange,
  createRepositoryChangeWithPaths: mocks.createRepositoryChangeWithPaths,
  findBindingLinksForChangedPath: mocks.findBindingLinksForChangedPath,
  markBindingLinkStale: mocks.markBindingLinkStale,
  movePathBinding: mocks.movePathBinding,
  touchRepositoryObserved: mocks.touchRepositoryObserved,
  listRunRepositoryChangesForTransaction:
    mocks.listRunRepositoryChangesForTransaction,
  listRunRepositoryChanges: mocks.listRunRepositoryChanges,
  withTransaction: mocks.withTransaction,
  upsertRunEntityLink: mocks.upsertRunEntityLink,
  findBindingLinksByLocator: mocks.findBindingLinksByLocator,
  markBindingLinkVerified: mocks.markBindingLinkVerified,
  updateRunDocs: mocks.updateRunDocs,
  countStaleBindingsForEntities: mocks.countStaleBindingsForEntities,
}))
vi.mock('../docs/docs.resolver.js', () => ({
  resolveDocsImpact: mocks.resolveDocsImpact,
}))
vi.mock('../docs/docs.reconcile.js', () => ({
  evaluateRunDocs: mocks.evaluateRunDocs,
}))

const { reconcile } = await import('./software.reconcile.js')

const HEAD = 'a'.repeat(40)

function evaluation(overrides: Record<string, unknown> = {}) {
  return {
    counts: { open: 0, satisfied: 1, attested: 0, blocked: 0, waived: 0 },
    health: 'clean',
    evidence: [
      {
        docsRevisionId: 'drv_1',
        pageId: 'dpg_1',
        entityId: 'swent-1',
        obligationId: 'dobl_1',
      },
    ],
    staleGeneratedSections: [],
    possiblyStaleSections: [],
    entityState: new Map([['swent-1', 'resolved']]),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant-1' })
  mocks.project.mockResolvedValue({ id: 'project-1' })
  mocks.findReconcileRun.mockResolvedValue({
    id: 'run-1',
    issueId: 'issue-1',
    createdAt: 100n,
    startedAt: 101n,
    baseRevision: null,
    headRevision: null,
  })
  mocks.findReconcileExecution.mockResolvedValue({ id: 'execution-1' })
  mocks.lockReconcileRun.mockImplementation(() => mocks.findReconcileRun())
  mocks.findProjectRepositoryLink.mockResolvedValue({ id: 'project-repo-1' })
  mocks.resolveEntityReference.mockResolvedValue({
    id: 'swent-1',
    docPageId: null,
  })
  mocks.findPriorRepositoryChange.mockResolvedValue(null)
  mocks.findTransactionRepositoryChange.mockResolvedValue(null)
  mocks.findBindingLinksForChangedPath.mockResolvedValue([])
  mocks.movePathBinding.mockResolvedValue(true)
  mocks.listRunRepositoryChanges.mockResolvedValue([])
  mocks.listRunRepositoryChangesForTransaction.mockResolvedValue([])
  mocks.countStaleBindingsForEntities.mockResolvedValue(0)
  mocks.findBindingLinksByLocator.mockResolvedValue([
    { id: 'binding-link-1', binding: { repositoryId: 'repo-1' } },
  ])
  mocks.withTransaction.mockImplementation((callback) => callback({}))
  mocks.resolveDocsImpact.mockResolvedValue({
    data: {
      obligations: [
        {
          id: 'dobl_1',
          entityId: 'swent-1',
          tier: 2,
          impactKind: 'binding-changed',
          reason: 'Bound source changed.',
          created: true,
        },
      ],
      unmapped: [],
      proposedStubs: [],
      unresolvedFlags: [],
      shadow: { wouldCreate: 0, deduped: 0, unmappedPaths: 0, stubsCreated: 0 },
    },
    error: null,
  })
  mocks.evaluateRunDocs.mockResolvedValue(evaluation())
})

describe('authoritative Run reconciliation', () => {
  it('keeps a caller-declared rename in review until VCS verifies the move', async () => {
    mocks.findBindingLinksForChangedPath.mockResolvedValue([
      {
        id: 'link-1',
        verifiedAt: 100n,
        binding: { id: 'binding-1', kind: 'path' },
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'rename:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [
        {
          repositoryId: 'repo-1',
          headRevision: HEAD,
          paths: [
            { path: 'src/new.ts', oldPath: 'src/old.ts', status: 'renamed' },
          ],
        },
      ],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error).toBeNull()
    expect(mocks.movePathBinding).not.toHaveBeenCalled()
    expect(mocks.markBindingLinkStale).toHaveBeenCalledWith(
      expect.anything(),
      'link-1',
      expect.objectContaining({
        freshness: 'needs-review',
        reason: 'rename-unverified',
        suggestedLocator: 'src/new.ts',
      })
    )
  })
  it('does not trust caller rename-plus-edit claims as verified path moves', async () => {
    mocks.findBindingLinksForChangedPath.mockResolvedValue([
      {
        id: 'link-1',
        verifiedAt: 100n,
        binding: { id: 'binding-1', kind: 'path' },
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'rename-edit:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [
        {
          repositoryId: 'repo-1',
          headRevision: HEAD,
          paths: [
            {
              path: 'src/new.ts',
              oldPath: 'src/old.ts',
              status: 'renamed-edited',
            },
          ],
        },
      ],
      contracts: [],
      behavioralHints: [],
    })

    expect(result.error).toBeNull()
    expect(mocks.movePathBinding).not.toHaveBeenCalled()
    expect(mocks.markBindingLinkStale).toHaveBeenCalledWith(
      expect.anything(),
      'link-1',
      expect.objectContaining({
        freshness: 'needs-review',
        reason: 'rename-unverified',
        runId: 'run-1',
      })
    )
  })
  it('keeps a trusted rename collision in review instead of marking links current', async () => {
    mocks.movePathBinding.mockResolvedValue(false)
    mocks.findBindingLinksForChangedPath.mockResolvedValue([
      {
        id: 'link-1',
        verifiedAt: 100n,
        binding: { id: 'binding-1', kind: 'path' },
      },
    ])
    mocks.listRunRepositoryChangesForTransaction.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        source: 'github-pr',
        headRevision: HEAD,
        observedAt: 100n,
        invalidatedAt: null,
        changedPaths: [
          { path: 'src/new.ts', oldPath: 'src/old.ts', status: 'renamed' },
        ],
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'rename-collision:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })

    expect(result.error).toBeNull()
    expect(mocks.markBindingLinkStale).toHaveBeenCalledWith(
      expect.anything(),
      'link-1',
      expect.objectContaining({
        freshness: 'needs-review',
        reason: 'rename-collision',
        suggestedLocator: 'src/new.ts',
      })
    )
  })
  it('applies signed PR rename evidence when reconcile omits caller file changes', async () => {
    mocks.findBindingLinksForChangedPath.mockResolvedValue([
      {
        id: 'link-1',
        verifiedAt: 100n,
        binding: { id: 'binding-1', kind: 'path' },
      },
    ])
    mocks.listRunRepositoryChangesForTransaction.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        source: 'github-pr',
        headRevision: HEAD,
        observedAt: 100n,
        invalidatedAt: null,
        changedPaths: [
          {
            path: 'src/new.ts',
            oldPath: 'src/old.ts',
            status: 'renamed-edited',
          },
        ],
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'server-scope:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })

    expect(result.error).toBeNull()
    expect(mocks.movePathBinding).toHaveBeenCalledWith(
      expect.anything(),
      'binding-1',
      'link-1',
      'src/old.ts',
      'src/new.ts',
      expect.anything()
    )
    expect(mocks.markBindingLinkStale).toHaveBeenCalledWith(
      expect.anything(),
      'link-1',
      expect.objectContaining({
        freshness: 'possibly-stale',
        reason: 'path-changed',
      })
    )
  })
  it('does not move a binding from an invalidated PR observation', async () => {
    mocks.findBindingLinksForChangedPath.mockResolvedValue([
      {
        id: 'link-1',
        verifiedAt: 100n,
        binding: { id: 'binding-1', kind: 'path' },
      },
    ])
    mocks.listRunRepositoryChangesForTransaction.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        source: 'github-pr',
        headRevision: HEAD,
        observedAt: 100n,
        invalidatedAt: 200n,
        changedPaths: [
          { path: 'src/new.ts', oldPath: 'src/old.ts', status: 'renamed' },
        ],
      },
    ])
    await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'invalidated:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    expect(mocks.movePathBinding).not.toHaveBeenCalled()
  })
  it('resolves impact over recorded and declared paths, then records computed health', async () => {
    mocks.listRunRepositoryChanges.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        changedPaths: [
          { path: 'src/recorded.ts', oldPath: null, status: 'modified' },
          { path: 'src/declared.ts', oldPath: null, status: 'modified' },
        ],
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        { entityRef: 'customers', relation: 'touched', rereadPaths: [] },
      ],
      changes: [
        {
          repositoryId: 'repo-1',
          headRevision: HEAD,
          paths: [{ path: 'src/declared.ts', status: 'modified' }],
        },
      ],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error).toBeNull()
    expect(mocks.resolveDocsImpact).toHaveBeenCalledWith(
      'org-1',
      'project-1',
      expect.objectContaining({
        runId: 'run-1',
        issueId: 'issue-1',
        repositoryId: 'repo-1',
        headRevision: HEAD,
        changedPaths: ['src/recorded.ts', 'src/declared.ts'],
      })
    )
    expect(mocks.evaluateRunDocs).toHaveBeenCalledWith(
      'tenant-1',
      'project-1',
      'run-1'
    )
    expect(mocks.updateRunDocs).toHaveBeenCalledWith(
      expect.anything(),
      'run-1',
      expect.objectContaining({
        docsStatus: 'clean',
        publicContractChanged: false,
        documentationEvidence: [
          {
            docsRevisionId: 'drv_1',
            pageId: 'dpg_1',
            entityId: 'swent-1',
            obligationId: 'dobl_1',
          },
        ],
      })
    )
    expect(result.data).toMatchObject({
      object: 'projects.software-reconciliation',
      runId: 'run-1',
      docsStatus: 'clean',
      docsHealth: 'clean',
      obligations: {
        open: 0,
        satisfied: 1,
        attested: 0,
        blocked: 0,
        waived: 0,
      },
      unresolvedFlags: [],
      linkedEntities: 1,
      staleBindings: 0,
    })
  })

  it('resolves impact from recorded paths when the declaration is empty', async () => {
    mocks.listRunRepositoryChanges.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        changedPaths: [
          { path: 'src/hidden.ts', oldPath: null, status: 'modified' },
        ],
      },
    ])
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error).toBeNull()
    expect(mocks.resolveDocsImpact).toHaveBeenCalledWith(
      'org-1',
      'project-1',
      expect.objectContaining({ changedPaths: ['src/hidden.ts'] })
    )
  })

  it.each([
    { source: 'github-pr', invalidatedAt: null, deletedPaths: ['src/gone.ts'] },
    { source: 'run', invalidatedAt: null, deletedPaths: [] },
    { source: 'github-pr', invalidatedAt: 123n, deletedPaths: [] },
  ])(
    'uses only current trusted deletion evidence: $source / $invalidatedAt',
    async ({ source, invalidatedAt, deletedPaths }) => {
      mocks.listRunRepositoryChanges.mockResolvedValue([
        {
          repositoryId: 'repo-1',
          source,
          invalidatedAt,
          changedPaths: [
            { path: 'src/gone.ts', oldPath: null, status: 'deleted' },
            { path: 'src/here.ts', oldPath: null, status: 'modified' },
          ],
        },
      ])
      const result = await reconcile('org-1', 'project-1', {
        runId: 'run-1',
        sourceRef: 'report:run-1',
        entities: [],
        changes: [],
        contracts: [],
        behavioralHints: [],
      })
      expect(result.error).toBeNull()
      expect(mocks.resolveDocsImpact).toHaveBeenCalledWith(
        'org-1',
        'project-1',
        expect.objectContaining({
          changedPaths: ['src/gone.ts', 'src/here.ts'],
          deletedPaths,
        })
      )
    }
  )

  it('links entities with computed Docs states instead of agent claims', async () => {
    mocks.evaluateRunDocs.mockResolvedValue(
      evaluation({ entityState: new Map([['swent-1', 'open']]) })
    )
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [
        { entityRef: 'customers', relation: 'touched', rereadPaths: [] },
      ],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error).toBeNull()
    expect(mocks.upsertRunEntityLink).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ entityId: 'swent-1', docsStatus: 'open' })
    )
  })

  it('fails runs that claim feature impact with no resolved Docs target', async () => {
    mocks.resolveDocsImpact.mockResolvedValue({
      data: {
        obligations: [],
        unmapped: [],
        proposedStubs: [],
        unresolvedFlags: [],
        shadow: {
          wouldCreate: 0,
          deduped: 0,
          unmappedPaths: 0,
          stubsCreated: 0,
        },
      },
      error: null,
    })
    mocks.evaluateRunDocs.mockResolvedValue(
      evaluation({
        counts: { open: 0, satisfied: 0, attested: 0, blocked: 0, waived: 0 },
        evidence: [],
        entityState: new Map(),
      })
    )
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
      newFeature: true,
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      docsStatus: 'failing',
      docsHealth: 'failing',
      unresolvedFlags: ['new-feature'],
    })
    expect(mocks.updateRunDocs).toHaveBeenCalledWith(
      expect.anything(),
      'run-1',
      expect.objectContaining({ docsStatus: 'failing' })
    )
  })

  it('propagates resolver errors without recording Docs health', async () => {
    mocks.listRunRepositoryChanges.mockResolvedValue([
      {
        repositoryId: 'repo-1',
        changedPaths: [{ path: 'src/a.ts', oldPath: null, status: 'modified' }],
      },
    ])
    mocks.resolveDocsImpact.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-request', message: 'bad path' },
    })
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(mocks.updateRunDocs).not.toHaveBeenCalled()
  })

  it('rejects a reused source reference with a different change set', async () => {
    mocks.findPriorRepositoryChange.mockResolvedValue({
      runId: 'run-1',
      repositoryId: 'repo-1',
      headRevision: HEAD,
      baseRevision: null,
      changedPaths: [{ path: 'src/old.ts', oldPath: null, status: 'modified' }],
    })
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      changes: [
        {
          repositoryId: 'repo-1',
          headRevision: HEAD,
          paths: [{ path: 'src/new.ts', status: 'modified' }],
        },
      ],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error?.code).toBe('projects/software-reconciliation-conflict')
    expect(mocks.withTransaction).not.toHaveBeenCalled()
  })

  it('does not verify references without an observed commit', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          rereadPaths: ['src/customers.ts'],
        },
      ],
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    expect(result.error).toBeNull()
    expect(result.data?.warnings).toContain(
      'Reference binding-link-1: no observed commit was supplied; freshness remains unchanged.'
    )
    expect(mocks.markBindingLinkVerified).not.toHaveBeenCalled()
    expect(mocks.updateRunDocs).toHaveBeenCalled()
  })
})
