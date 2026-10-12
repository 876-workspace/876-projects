import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  findReconcileRun: vi.fn(),
  findReconcileExecution: vi.fn(),
  findProjectRepositoryLink: vi.fn(),
  resolveEntityReference: vi.fn(),
  findPriorRepositoryChange: vi.fn(),
  withTransaction: vi.fn(),
  upsertRunEntityLink: vi.fn(),
  findBindingLinksByLocator: vi.fn(),
  markBindingLinkVerified: vi.fn(),
  updateRunDocs: vi.fn(),
  countStaleBindingsForEntities: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('./software.repository.js', () => ({
  findReconcileRun: mocks.findReconcileRun,
  findReconcileExecution: mocks.findReconcileExecution,
  findProjectRepositoryLink: mocks.findProjectRepositoryLink,
  resolveEntityReference: mocks.resolveEntityReference,
  findPriorRepositoryChange: mocks.findPriorRepositoryChange,
  withTransaction: mocks.withTransaction,
  upsertRunEntityLink: mocks.upsertRunEntityLink,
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
  mocks.findProjectRepositoryLink.mockResolvedValue({ id: 'project-repo-1' })
  mocks.resolveEntityReference.mockResolvedValue({
    id: 'swent-1',
    docPageId: null,
  })
  mocks.findPriorRepositoryChange.mockResolvedValue(null)
  mocks.countStaleBindingsForEntities.mockResolvedValue(0)
  mocks.findBindingLinksByLocator.mockResolvedValue([
    { id: 'binding-link-1', binding: { repositoryId: 'repo-1' } },
  ])
  mocks.withTransaction.mockImplementation((callback) => callback({}))
})

describe('Run software reconciliation', () => {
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
})
