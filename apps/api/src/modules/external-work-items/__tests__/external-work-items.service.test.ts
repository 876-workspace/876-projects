import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formalIssueDocumentSchema } from '@876/projects/formal-issue'
import { getError } from '../../../http/errors.js'
import { GitHubProviderError } from '../../../providers/github/github-issues.js'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  retrieveRepository: vi.fn(),
  issue: vi.fn(),
  associations: vi.fn(),
  provider: vi.fn(),
  store: {
    list: vi.fn(),
    get: vi.fn(),
    getInstallation: vi.fn(),
    getConnection: vi.fn(),
    getConfig: vi.fn(),
    reserve: vi.fn(),
    claim: vi.fn(),
    markRemote: vi.fn(),
    releaseRejected: vi.fn(),
    attach: vi.fn(),
    updateSnapshot: vi.fn(),
    unlink: vi.fn(),
    markUnavailable: vi.fn(),
  },
  remote: {
    getIssue: vi.fn(),
    searchIssues: vi.fn(),
    recoverPublication: vi.fn(),
    createIssue: vi.fn(),
    updateIssue: vi.fn(),
  },
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.issue }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../../delivery/index.js', () => ({
  listProjectRepositories: mocks.associations,
  retrieveRepository: mocks.retrieveRepository,
}))
vi.mock('../external-work-items.repository.js', () => mocks.store)
vi.mock('../../../providers/github/github-issues.js', async (original) => ({
  ...(await original<typeof import('../../../providers/github/github-issues.js')>()),
  createGitHubIssueProvider: mocks.provider,
}))
const service = await import('../external-work-items.service.js')
const document = formalIssueDocumentSchema.parse({
  type: 'feature',
  title: 'Add exports',
  summary: 'Export invoices.',
})
const remote = {
  provider: 'github' as const,
  externalId: '900',
  number: 42,
  nodeId: 'node900',
  repositoryId: '88',
  repository: 'org/repo',
  title: 'Add exports',
  body: 'formal',
  state: 'open' as const,
  type: 'Feature',
  typeId: 't1',
  url: 'https://github.com/org/repo/issues/42',
  updatedAt: 1700000000,
  labels: [],
}
const row = {
  id: 'extwi_1',
  tenantId: 'tenant_1',
  workItemId: 'iss_1',
  provider: 'github',
  kind: 'issue',
  repositoryId: 'repo_1',
  repositoryName: 'org/repo',
  externalId: '900',
  externalNumber: 42,
  externalNodeId: 'node900',
  url: remote.url,
  titleSnapshot: remote.title,
  externalType: 'Feature',
  externalState: 'open',
  publicationToken: 'extpub_abcdefgh',
  renderedBodyHash: service.hashBody(remote.body),
  formalDocument: document,
  origin: 'published-by-projects',
  availability: 'available',
  externalUpdatedAt: 1700000000n,
  lastSyncedAt: 1700000000n,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}
const input = {
  repositoryId: 'repo_1',
  document,
  githubType: 'Feature' as const,
}
const reservation = {
  id: 'pub1',
  token: 'extpub_abcdefgh',
  status: 'reserved',
  formalDocument: document,
  remoteIssueNumber: null,
  createdAt: 1700000000n,
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant_1' })
  mocks.retrieveRepository.mockResolvedValue({
    data: { id: 'repo_1' },
    error: null,
  })
  mocks.issue.mockResolvedValue({
    data: {
      id: 'iss_1',
      projectId: 'prj_1',
      title: 'Add exports',
      identifier: 'PROJ-1',
      typeKey: 'feature',
      labels: [],
      status: 'in-progress',
    },
    error: null,
  })
  mocks.associations.mockResolvedValue({
    data: [{ repositoryId: 'repo_1' }],
    error: null,
  })
  mocks.store.getConfig.mockResolvedValue({
    publicationPolicy: 'suggest',
    primaryRepositoryId: 'repo_1',
    typeMappings: { feature: 'Feature' },
    labelMappings: {},
  })
  mocks.store.getConnection.mockResolvedValue({
    installationId: '1',
    githubRepositoryId: '88',
  })
  mocks.store.list.mockResolvedValue([])
  mocks.store.get.mockResolvedValue(row)
  mocks.store.reserve.mockResolvedValue(reservation)
  mocks.store.claim.mockResolvedValue(true)
  mocks.store.attach.mockResolvedValue(row)
  mocks.store.updateSnapshot.mockResolvedValue(row)
  mocks.remote.getIssue.mockResolvedValue(remote)
  mocks.remote.searchIssues.mockResolvedValue([])
  mocks.remote.createIssue.mockResolvedValue(remote)
  mocks.remote.updateIssue.mockResolvedValue(remote)
  mocks.provider.mockResolvedValue({
    ...mocks.remote,
    repository: {
      id: '88',
      name: 'org/repo',
      defaultBranch: 'main',
      issueTypes: [{ id: 't1', name: 'Feature' }],
      capabilities: {
        issues: { read: true, write: true },
        issueTypes: { read: true, write: true },
        issueFields: { read: false, write: false },
      },
    },
  })
})

describe('selective external publication', () => {
  it('rejects installation access not registered to the workspace', async () => {
    mocks.store.getInstallation.mockResolvedValue(null)
    expect(
      (
        await service.connectRepository('org1', 'repo_1', {
          installationId: '7',
          githubRepositoryId: '88',
        })
      ).error?.code
    ).toBe('projects/github-installation-missing')
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('requires explicit repository even when a different repository has an existing link', async () => {
    mocks.store.getConfig.mockResolvedValue(null)
    mocks.associations.mockResolvedValue({
      data: [{ repositoryId: 'repo_1' }, { repositoryId: 'repo_2' }],
      error: null,
    })
    mocks.store.list.mockResolvedValue([row])
    expect(
      (
        await service.publish('org1', 'PROJ-1', {
          document,
          githubType: 'Feature',
        })
      ).error?.code
    ).toBe('projects/github-repository-selection-required')
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
  })
  it('shows direct title edits as a conflict even when body did not change', async () => {
    mocks.remote.getIssue.mockResolvedValue({
      ...remote,
      title: 'Human improved title',
    })
    expect(
      (await service.get('org1', 'PROJ-1', 'extwi_1')).data?.syncStatus
    ).toBe('remote-edited')
    expect(
      (
        await service.update('org1', 'PROJ-1', 'extwi_1', {
          document,
          expectedRemoteBodyHash: service.hashBody(remote.body),
        })
      ).error?.code
    ).toBe('projects/github-publication-conflict')
  })

  it('previews without writing GitHub or local records', async () => {
    const result = await service.preview('org1', 'PROJ-1', input)
    expect(result.error).toBeNull()
    expect(result.data?.body).toBe('## Summary\n\nExport invoices.')
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
    expect(mocks.store.reserve).not.toHaveBeenCalled()
  })
  it('reserves before create, writes opaque marker, persists then applies native type', async () => {
    const result = await service.publish('org1', 'PROJ-1', input)
    expect(result.error).toBeNull()
    expect(mocks.remote.createIssue).toHaveBeenCalledWith(
      'Add exports',
      expect.stringContaining(
        '<!-- 876-projects-publication: extpub_abcdefgh; schema=1 -->'
      )
    )
    expect(mocks.store.reserve.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.remote.createIssue.mock.invocationCallOrder[0]
    )
    expect(mocks.store.attach.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.remote.updateIssue.mock.invocationCallOrder[0]
    )
    expect(mocks.remote.updateIssue).toHaveBeenCalledWith(42, {
      type: 'Feature',
    })
  })
  it('returns an existing local link without another remote call', async () => {
    mocks.store.list.mockResolvedValue([row])
    const result = await service.publish('org1', 'PROJ-1', input)
    expect(result.data?.link.externalNumber).toBe(42)
    expect(mocks.provider).not.toHaveBeenCalled()
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
  })
  it('requires conscious possible-duplicate acknowledgement including closed issues', async () => {
    mocks.remote.searchIssues.mockResolvedValue([
      { ...remote, state: 'closed' },
    ])
    expect((await service.publish('org1', 'PROJ-1', input)).error?.code).toBe(
      'projects/github-possible-duplicates'
    )
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
    expect(
      (
        await service.publish('org1', 'PROJ-1', {
          ...input,
          allowPossibleDuplicates: true,
        })
      ).error
    ).toBeNull()
  })
  it('recovers remote success after local persistence fails without a second create', async () => {
    mocks.store.attach.mockRejectedValueOnce(new Error('database unavailable'))
    await expect(service.publish('org1', 'PROJ-1', input)).rejects.toThrow(
      'database unavailable'
    )
    mocks.store.reserve.mockResolvedValue({
      ...reservation,
      status: 'remote-created',
      remoteIssueNumber: 42,
    })
    const retry = await service.publish('org1', 'PROJ-1', input)
    expect(retry.data?.recovered).toBe(true)
    expect(mocks.remote.createIssue).toHaveBeenCalledTimes(1)
  })
  it('recovers an ambiguous create using token before any further create', async () => {
    mocks.remote.createIssue.mockRejectedValueOnce(
      new GitHubProviderError('projects/github-unavailable', true)
    )
    expect((await service.publish('org1', 'PROJ-1', input)).error?.code).toBe(
      'projects/github-unavailable'
    )
    expect(mocks.store.releaseRejected).not.toHaveBeenCalled()
    mocks.store.reserve.mockResolvedValue({
      ...reservation,
      status: 'attempting',
    })
    mocks.remote.recoverPublication.mockResolvedValue(remote)
    expect(
      (await service.publish('org1', 'PROJ-1', input)).data?.recovered
    ).toBe(true)
    expect(mocks.remote.createIssue).toHaveBeenCalledTimes(1)
  })
  it('keeps uncertainty pending when recovery cannot find an issue', async () => {
    mocks.store.reserve.mockResolvedValue({
      ...reservation,
      status: 'attempting',
    })
    mocks.remote.recoverPublication.mockResolvedValue(null)
    expect((await service.publish('org1', 'PROJ-1', input)).error?.code).toBe(
      'projects/github-publication-pending'
    )
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
  })
  it('prevents concurrent creation when reservation claim is lost', async () => {
    mocks.store.claim.mockResolvedValue(false)
    expect((await service.publish('org1', 'PROJ-1', input)).error?.code).toBe(
      'projects/github-publication-pending'
    )
    expect(mocks.remote.createIssue).not.toHaveBeenCalled()
  })
  it('persists publication when optional native type fails', async () => {
    mocks.remote.updateIssue.mockRejectedValue(
      new GitHubProviderError('projects/github-permission-required')
    )
    const result = await service.publish('org1', 'PROJ-1', input)
    expect(result.data?.link.externalId).toBe('900')
    expect(result.data?.warnings).toEqual([
      expect.stringContaining('optional metadata'),
    ])
  })
  it('rejects unauthorized repositories and mismatched tenant links', async () => {
    expect(
      (
        await service.preview('org1', 'PROJ-1', {
          ...input,
          repositoryId: 'other',
        })
      ).error?.code
    ).toBe('projects/github-repository-unauthorized')
    mocks.store.get.mockResolvedValue(null)
    expect((await service.get('org2', 'PROJ-1', 'extwi_1')).error?.code).toBe(
      'projects/external-work-item-not-found'
    )
    expect(mocks.store.get).toHaveBeenCalledWith('tenant_1', 'iss_1', 'extwi_1')
  })
  it('requires explicit type mapping and blocks sensitive or disabled publication', async () => {
    mocks.store.getConfig.mockResolvedValue(null)
    expect(
      (await service.preview('org1', 'PROJ-1', { document })).error?.code
    ).toBe('projects/github-type-mapping-required')
    expect(
      (
        await service.preview('org1', 'PROJ-1', {
          ...input,
          securitySensitive: true,
        })
      ).error?.code
    ).toBe('projects/github-sensitive-content')
    mocks.store.getConfig.mockResolvedValue({
      publicationPolicy: 'disabled',
      primaryRepositoryId: null,
      typeMappings: {},
      labelMappings: {},
    })
    expect((await service.preview('org1', 'PROJ-1', input)).error?.code).toBe(
      'projects/github-publication-disabled'
    )
  })
  it('fetches authoritative metadata when linking existing and surfaces mapping conflicts', async () => {
    expect(
      (
        await service.link('org1', 'PROJ-1', {
          repositoryId: 'repo_1',
          githubIssueNumber: 42,
        })
      ).data?.externalId
    ).toBe('900')
    expect(mocks.remote.getIssue).toHaveBeenCalledWith(42)
    mocks.store.attach.mockResolvedValue(
      getError('projects/github-external-issue-already-linked')
    )
    expect(
      (
        await service.link('org1', 'PROJ-1', {
          repositoryId: 'repo_1',
          githubIssueNumber: 42,
        })
      ).error?.code
    ).toBe('projects/github-external-issue-already-linked')
  })
  it('refreshes closed state independently without updating Projects lifecycle', async () => {
    mocks.remote.getIssue.mockResolvedValue({ ...remote, state: 'closed' })
    await service.refresh('org1', 'PROJ-1', 'extwi_1')
    expect(mocks.store.updateSnapshot).toHaveBeenCalledWith(
      'tenant_1',
      'iss_1',
      'extwi_1',
      expect.objectContaining({ state: 'closed' }),
      undefined
    )
    expect(mocks.remote.updateIssue).not.toHaveBeenCalled()
  })
  it('preserves inaccessible historical links and never calls remote on unlink', async () => {
    mocks.remote.getIssue.mockRejectedValue(
      new GitHubProviderError('projects/github-issue-not-found')
    )
    await service.refresh('org1', 'PROJ-1', 'extwi_1')
    expect(mocks.store.markUnavailable).toHaveBeenCalledWith(
      'tenant_1',
      'extwi_1'
    )
    vi.clearAllMocks()
    await service.unlink('org1', 'PROJ-1', 'extwi_1', 'user1')
    expect(mocks.store.unlink).toHaveBeenCalledWith(
      'tenant_1',
      'iss_1',
      'extwi_1',
      'user1'
    )
    expect(mocks.provider).not.toHaveBeenCalled()
  })
  it('protects direct remote edits and requires hash plus explicit overwrite', async () => {
    mocks.remote.getIssue.mockResolvedValue({
      ...remote,
      body: 'Human edited context.',
    })
    const change = {
      document,
      expectedRemoteBodyHash: service.hashBody('Human edited context.'),
    }
    expect(
      (await service.update('org1', 'PROJ-1', 'extwi_1', change)).error?.code
    ).toBe('projects/github-publication-conflict')
    expect(mocks.remote.updateIssue).not.toHaveBeenCalled()
    expect(
      (
        await service.update('org1', 'PROJ-1', 'extwi_1', {
          ...change,
          overwriteRemoteChanges: true,
        })
      ).error
    ).toBeNull()
    expect(
      (
        await service.update('org1', 'PROJ-1', 'extwi_1', {
          ...change,
          expectedRemoteBodyHash: '0'.repeat(64),
          overwriteRemoteChanges: true,
        })
      ).error?.code
    ).toBe('projects/github-publication-conflict')
  })

  it('requires explicit overwrite approval before updating a linked existing issue', async () => {
    mocks.store.get.mockResolvedValue({
      ...row,
      renderedBodyHash: null,
      formalDocument: null,
      origin: 'linked-existing',
    })
    const change = {
      document,
      expectedRemoteBodyHash: service.hashBody(remote.body),
    }

    expect(
      (await service.update('org1', 'PROJ-1', 'extwi_1', change)).error?.code
    ).toBe('projects/github-publication-conflict')
    expect(mocks.remote.updateIssue).not.toHaveBeenCalled()

    expect(
      (
        await service.update('org1', 'PROJ-1', 'extwi_1', {
          ...change,
          overwriteRemoteChanges: true,
        })
      ).error
    ).toBeNull()
  })
})
