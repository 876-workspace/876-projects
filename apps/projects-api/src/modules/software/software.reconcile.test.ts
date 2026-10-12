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
  withTransaction: vi.fn(),
  upsertRunEntityLink: vi.fn(),
  findAuthoredWikiRevision: vi.fn(),
  findBindingLinksByLocator: vi.fn(),
  markBindingLinkVerified: vi.fn(),
  updateRunDocs: vi.fn(),
  countStaleBindingsForEntities: vi.fn(),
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
  withTransaction: mocks.withTransaction,
  upsertRunEntityLink: mocks.upsertRunEntityLink,
  findAuthoredWikiRevision: mocks.findAuthoredWikiRevision,
  findBindingLinksByLocator: mocks.findBindingLinksByLocator,
  markBindingLinkVerified: mocks.markBindingLinkVerified,
  updateRunDocs: mocks.updateRunDocs,
  countStaleBindingsForEntities: mocks.countStaleBindingsForEntities,
}))

const { reconcile } = await import('./software.reconcile.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant-1' })
  mocks.project.mockResolvedValue({ id: 'project-1' })
  mocks.findReconcileRun.mockResolvedValue({
    id: 'run-1',
    createdAt: 100n,
    startedAt: 101n,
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
  mocks.findAuthoredWikiRevision.mockResolvedValue(null)
  mocks.countStaleBindingsForEntities.mockResolvedValue(0)
  mocks.findBindingLinksByLocator.mockResolvedValue([
    { id: 'binding-link-1', binding: { repositoryId: 'repo-1' } },
  ])
  mocks.withTransaction.mockImplementation((callback) => callback({}))
})

describe('Run software reconciliation', () => {
  it('records validated standalone architecture documentation evidence', async () => {
    mocks.findAuthoredWikiRevision.mockResolvedValue({ id: 'revision-1' })
    const evidence = { wikiPageId: 'page-1', revisionId: 'revision-1' }
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'architecture:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [],
      docsStatus: 'updated',
      publicContractChanged: true,
      documentationEvidence: [evidence],
    })
    expect(result.error).toBeNull()
    expect(mocks.findAuthoredWikiRevision).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        projectId: 'project-1',
        pageId: 'page-1',
        revisionId: 'revision-1',
        executionId: 'execution-1',
        since: 101n,
      })
    )
    expect(mocks.updateRunDocs).toHaveBeenCalledWith(
      expect.anything(),
      'run-1',
      expect.objectContaining({ documentationEvidence: [evidence] })
    )
  })

  it('rejects standalone documentation evidence without an applicable revision', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'architecture:run-1',
      executionId: 'execution-1',
      entities: [],
      changes: [],
      docsStatus: 'updated',
      publicContractChanged: true,
      documentationEvidence: [
        { wikiPageId: 'page-1', revisionId: 'revision-foreign' },
      ],
    })
    expect(result.error).not.toBeNull()
    expect(mocks.updateRunDocs).not.toHaveBeenCalled()
  })

  it('does not show a green reference without an observed commit', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          docs: 'no-impact',
          reason: 'No behavior changed.',
          rereadPaths: ['src/customers.ts'],
        },
      ],
      changes: [],
      docsStatus: 'not-needed',
      publicContractChanged: false,
    })
    expect(result.error).toBeNull()
    expect(result.data?.warnings).toContain(
      'Reference binding-link-1: no observed commit was supplied; freshness remains unchanged.'
    )
    expect(mocks.markBindingLinkVerified).not.toHaveBeenCalled()
    expect(mocks.updateRunDocs).toHaveBeenCalled()
  })

  it('rejects a reused source reference with a different change set', async () => {
    mocks.findPriorRepositoryChange.mockResolvedValue({
      runId: 'run-1',
      repositoryId: 'repo-1',
      headRevision: 'a'.repeat(40),
      baseRevision: null,
      changedPaths: [{ path: 'src/old.ts', oldPath: null, status: 'modified' }],
    })
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      docsStatus: 'updated',
      publicContractChanged: false,
      changes: [
        {
          repositoryId: 'repo-1',
          headRevision: 'a'.repeat(40),
          paths: [{ path: 'src/new.ts', status: 'modified' }],
        },
      ],
    })
    expect(result.error?.code).toBe('projects/software-reconciliation-conflict')
    expect(mocks.withTransaction).not.toHaveBeenCalled()
  })

  it('rejects contradictory public-contract metadata without blocking Run completion', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      entities: [],
      changes: [],
      docsStatus: 'not-needed',
      publicContractChanged: true,
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.withTransaction).not.toHaveBeenCalled()
  })

  it('rejects docs=updated without an authored Wiki revision', async () => {
    mocks.resolveEntityReference.mockResolvedValue({
      id: 'swent-1',
      docPageId: 'wiki-1',
    })
    mocks.findAuthoredWikiRevision.mockResolvedValue(null)
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          docs: 'updated',
          rereadPaths: ['src/customers.ts'],
        },
      ],
      changes: [],
      docsStatus: 'updated',
      publicContractChanged: false,
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.upsertRunEntityLink).not.toHaveBeenCalled()
    expect(mocks.updateRunDocs).not.toHaveBeenCalled()
  })

  it('accepts docs=updated with an authored Wiki revision', async () => {
    mocks.resolveEntityReference.mockResolvedValue({
      id: 'swent-1',
      docPageId: 'wiki-1',
    })
    mocks.findAuthoredWikiRevision.mockResolvedValue({ id: 'revision-1' })
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          docs: 'updated',
          rereadPaths: ['src/customers.ts'],
        },
      ],
      changes: [],
      docsStatus: 'updated',
      publicContractChanged: false,
    })
    expect(result.error).toBeNull()
    expect(mocks.updateRunDocs).toHaveBeenCalled()
  })

  it('rejects docs=no-impact without a reason', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          docs: 'no-impact',
          rereadPaths: [],
        },
      ],
      changes: [],
      docsStatus: 'not-needed',
      publicContractChanged: false,
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    // The false claim is rejected before anything is recorded; the Run
    // itself remains free to terminate.
    expect(mocks.upsertRunEntityLink).not.toHaveBeenCalled()
    expect(mocks.updateRunDocs).not.toHaveBeenCalled()
  })

  it('accepts docs=pending as a valid terminal reconciliation state', async () => {
    const result = await reconcile('org-1', 'project-1', {
      runId: 'run-1',
      sourceRef: 'report:run-1',
      executionId: 'execution-1',
      entities: [
        {
          entityRef: 'customers',
          relation: 'touched',
          docs: 'pending',
          rereadPaths: [],
        },
      ],
      changes: [],
      docsStatus: 'pending',
      publicContractChanged: false,
    })
    expect(result.error).toBeNull()
    expect(mocks.updateRunDocs).toHaveBeenCalledWith(
      expect.anything(),
      'run-1',
      expect.objectContaining({ docsStatus: 'pending' })
    )
  })
})
