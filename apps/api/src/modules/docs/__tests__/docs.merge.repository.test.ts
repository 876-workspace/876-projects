import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  docsPage: { findMany: vi.fn(), updateMany: vi.fn() },
  docsRevision: { findMany: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  softwareEntityLink: { findMany: vi.fn() },
  $transaction: vi.fn(),
}))
const mocks = vi.hoisted(() => ({
  listFiles: vi.fn(),
  reconcileSignedMerge: vi.fn(),
  resolveRun: vi.fn(),
  resolveOrganizationId: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  findRunForReconcile: vi.fn(),
  listRunChanges: vi.fn(),
  lockRunForReconcile: vi.fn(),
  setEntityDocDepth: vi.fn(),
  recordRunDocsOutcome: vi.fn(),
  runInTransaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({})
  ),
  publishRevision: vi.fn(),
  listPagesByEntityIds: vi.fn(),
  evaluateRunDocs: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({ prisma: db }))
vi.mock('../../../providers/github/github-issues.js', () => ({
  createGitHubIssueProvider: vi.fn(async () => ({
    listPullRequestFiles: mocks.listFiles,
    repository: { defaultBranch: 'main' },
  })),
}))
vi.mock('../../development-links/index.js', () => ({
  reconcileSignedMerge: mocks.reconcileSignedMerge,
}))
vi.mock('../../delivery/index.js', () => ({
  resolveRun: mocks.resolveRun,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: mocks.resolveOrganizationId,
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../../software/index.js', () => ({
  findRunForReconcile: mocks.findRunForReconcile,
  listRunChanges: mocks.listRunChanges,
  lockRunForReconcile: mocks.lockRunForReconcile,
  setEntityDocDepth: mocks.setEntityDocDepth,
  recordRunDocsOutcome: mocks.recordRunDocsOutcome,
  runInTransaction: mocks.runInTransaction,
}))
vi.mock('../docs.revisions.repository.js', () => ({
  publishRevision: mocks.publishRevision,
}))
vi.mock('../docs.context.repository.js', () => ({
  listPagesByEntityIds: mocks.listPagesByEntityIds,
}))
vi.mock('../docs.reconcile.js', () => ({
  evaluateRunDocs: mocks.evaluateRunDocs,
}))
const { reconcileUnitPages } = await import('../docs.merge.repository.js')
const { reconcilePostMerge } = await import('../docs.merge.js')
const { reconcileDocsForSignedMerge } = await import(
  '../../code/code.merge-reconciliation.js'
)

const SHA_HEAD = 'a'.repeat(40)
const SHA_MERGE = 'b'.repeat(40)
const SHA_BASE = 'c'.repeat(40)
const CONNECTION = {
  tenantId: 'tenant',
  repositoryId: 'repo',
  installationId: '7',
  githubRepositoryId: '88',
  fullName: 'org/repo',
}
const PAYLOAD = {
  action: 'closed',
  installation: { id: 7 },
  repository: { id: 88 },
  pull_request: {
    number: 832,
    merged: true,
    html_url: 'https://github.com/org/repo/pull/832',
    merge_commit_sha: SHA_MERGE,
    head: { sha: SHA_HEAD },
    base: { sha: SHA_BASE, ref: 'main' },
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  db.$transaction.mockImplementation(async (fn) => fn(db))
  db.docsPage.updateMany.mockResolvedValue({ count: 1 })
  db.docsRevision.findMany.mockResolvedValue([])
  db.docsRevision.findUniqueOrThrow.mockResolvedValue({
    id: 'rev',
    publicationEvidence: { boundary: 'workspace-observation' },
  })
  db.softwareEntityLink.findMany.mockResolvedValue([{ entityId: 'entity' }])
  mocks.reconcileSignedMerge.mockResolvedValue({
    updated: 1,
    runIds: ['run'],
    event: PAYLOAD,
  })
  mocks.resolveOrganizationId.mockResolvedValue('org')
  mocks.resolveTenant.mockResolvedValue({ id: 'tenant' })
  mocks.resolveProject.mockResolvedValue({ id: 'project', key: 'demo' })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'run', projectId: 'project', baseRevision: SHA_BASE },
    error: null,
  })
  mocks.findRunForReconcile.mockResolvedValue({ id: 'run', issueId: 'iss' })
  mocks.listRunChanges.mockResolvedValue([
    {
      repositoryId: 'repo',
      source: 'github-pr',
      invalidatedAt: null,
      headRevision: SHA_HEAD,
      changedPaths: [{ path: 'src/a.ts', status: 'modified' }],
    },
  ])
  mocks.lockRunForReconcile.mockResolvedValue({ id: 'run' })
  mocks.listPagesByEntityIds.mockResolvedValue([])
  mocks.evaluateRunDocs.mockResolvedValue({
    units: { covered: 1, missing: [], stale: [] },
    health: 'clean',
    evidence: [],
  })
})

it('verifies a published unit and records merge evidence, but skips pending approval', async () => {
  db.docsPage.findMany.mockResolvedValue([
    { id: 'page', entityId: 'entity', publishedRevisionId: 'rev', sourceAnchors: [{ path: 'src/a.ts' }], revisions: [] },
    { id: 'pending', entityId: 'entity', publishedRevisionId: 'other', sourceAnchors: [{ path: 'src/a.ts' }], revisions: [{ id: 'draft' }] },
  ])
  await reconcileUnitPages('tenant', 'project', ['entity'], [], [], 'sha', 123)
  expect(db.docsPage.updateMany).toHaveBeenCalledTimes(1)
  expect(db.docsPage.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { unitStatus: 'verified' } }))
  expect(db.docsRevision.update).toHaveBeenCalledWith({ where: { id: 'rev' }, data: { publicationEvidence: { boundary: 'workspace-observation', providerMergeRevision: 'sha', observedAt: 123 } } })
})

it('marks an anchored deleted source stale', async () => {
  db.docsPage.findMany.mockResolvedValue([{ id: 'page', entityId: 'other', publishedRevisionId: 'rev', sourceAnchors: [{ path: 'src/a.ts' }], revisions: [] }])
  await reconcileUnitPages('tenant', 'project', [], ['src/a.ts'], ['src/a.ts'], 'sha', 123)
  expect(db.docsPage.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { unitStatus: 'stale' } }))
  expect(db.docsRevision.update).not.toHaveBeenCalled()
})

it('webhook payload with a removed file makes the page stale', async () => {
  db.docsPage.findMany.mockResolvedValue([
    {
      id: 'page',
      entityId: 'entity',
      publishedRevisionId: 'rev',
      sourceAnchors: [{ path: 'src/a.ts' }],
      revisions: [],
    },
  ])
  mocks.listFiles.mockResolvedValue([{ path: 'src/a.ts', status: 'deleted' }])
  await reconcileDocsForSignedMerge(CONNECTION, PAYLOAD)
  expect(db.docsPage.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ id: 'page' }),
      data: { unitStatus: 'stale' },
    })
  )
  expect(db.docsRevision.update).not.toHaveBeenCalled()
})

it('webhook payload with only modified files marks the page verified and leaves approval-pending pages untouched', async () => {
  db.docsPage.findMany.mockResolvedValue([
    {
      id: 'page',
      entityId: 'entity',
      publishedRevisionId: 'rev',
      sourceAnchors: [{ path: 'src/a.ts' }],
      revisions: [],
    },
    {
      id: 'pending-page',
      entityId: 'entity',
      publishedRevisionId: 'rev-pending',
      sourceAnchors: [{ path: 'src/a.ts' }],
      revisions: [{ id: 'draft-awaiting' }],
    },
  ])
  mocks.listFiles.mockResolvedValue([{ path: 'src/a.ts', status: 'modified' }])
  await reconcileDocsForSignedMerge(CONNECTION, PAYLOAD)
  expect(db.docsPage.updateMany).toHaveBeenCalledTimes(1)
  expect(db.docsPage.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ id: 'page' }),
      data: { unitStatus: 'verified' },
    })
  )
  expect(db.docsRevision.update).toHaveBeenCalledWith({
    where: { id: 'rev' },
    data: {
      publicationEvidence: {
        boundary: 'workspace-observation',
        providerMergeRevision: SHA_MERGE,
        observedAt: expect.any(Number),
      },
    },
  })
})

it('mismatched revision verifies nothing and reports why', async () => {
  db.docsPage.findMany.mockResolvedValue([
    {
      id: 'page',
      entityId: 'entity',
      publishedRevisionId: 'rev',
      sourceAnchors: [{ path: 'src/a.ts' }],
      revisions: [],
    },
  ])
  mocks.listRunChanges.mockResolvedValue([
    {
      repositoryId: 'repo',
      source: 'github-pr',
      invalidatedAt: null,
      headRevision: 'd'.repeat(40),
      changedPaths: [{ path: 'src/a.ts', status: 'modified' }],
    },
  ])
  const result = await reconcilePostMerge(
    'org',
    'project',
    {
      runId: 'run',
      baseRevision: SHA_BASE,
      mergeRevision: SHA_MERGE,
      repositoryId: 'repo',
      contracts: [],
    },
    {
      repositoryId: 'repo',
      changedPaths: [{ path: 'src/a.ts', status: 'modified' }],
      defaultBranch: true,
      headRevision: SHA_HEAD,
    }
  )
  expect(result.error).toBeNull()
  expect(db.docsPage.updateMany).not.toHaveBeenCalled()
  expect(result.data?.warnings.join(' ')).toContain('Skipped unit verification')
})

it('old path-string caller still works', async () => {
  db.docsPage.findMany.mockResolvedValue([
    {
      id: 'page',
      entityId: 'entity',
      publishedRevisionId: 'rev',
      sourceAnchors: [{ path: 'src/a.ts' }],
      revisions: [],
    },
  ])
  mocks.listRunChanges.mockResolvedValue([
    {
      repositoryId: 'repo',
      source: 'github-pr',
      invalidatedAt: null,
      headRevision: SHA_MERGE,
      changedPaths: [{ path: 'src/a.ts', status: 'modified' }],
    },
  ])
  const result = await reconcilePostMerge(
    'org',
    'project',
    {
      runId: 'run',
      baseRevision: SHA_BASE,
      mergeRevision: SHA_MERGE,
      repositoryId: 'repo',
      contracts: [],
    },
    {
      repositoryId: 'repo',
      changedPaths: ['src/a.ts'],
      defaultBranch: true,
    }
  )
  expect(result.error).toBeNull()
  expect(db.docsPage.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ id: 'page' }),
      data: { unitStatus: 'verified' },
    })
  )
})
