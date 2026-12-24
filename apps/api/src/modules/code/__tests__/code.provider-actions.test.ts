import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GitHubProviderError } from '../../../providers/github/github-issues.js'

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  findLinkback: vi.fn(),
  saveLinkback: vi.fn(),
  getPr: vi.fn(),
  getConnection: vi.fn(),
  activity: vi.fn(),
  provider: vi.fn(),
  retrieveIssue: vi.fn(),
  resolveTenant: vi.fn(),
  resolveOrg: vi.fn(),
  exclusive: vi.fn(),
  link: vi.fn(),
  copied: vi.fn(),
}))
vi.mock('../code.repository.js', () => ({
  getProjectGitHubConfig: mocks.config,
  findLinkback: mocks.findLinkback,
  saveLinkback: mocks.saveLinkback,
  getPullRequestById: mocks.getPr,
  getConnectionState: mocks.getConnection,
  recordIssueActivity: mocks.activity,
}))
vi.mock('../../../providers/github/github-pull-requests.js', () => ({
  createGitHubCodeProvider: mocks.provider,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.retrieveIssue }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
  resolveOrganizationId: mocks.resolveOrg,
}))
vi.mock('../../development-links/index.js', () => ({
  emitBranchCopied: mocks.copied,
  linkGitHubDevelopmentObject: mocks.link,
  listExclusivelyLinkedOpenPullRequests: mocks.exclusive,
}))

const actions = await import('../code.provider-actions.js')
const connection = {
  tenantId: 't1',
  repositoryId: 'repo1',
  installationId: '7',
  githubRepositoryId: '88',
  enabled: true,
  removedAt: null,
  installation: { state: 'active' },
}
const permission = () =>
  new GitHubProviderError('projects/github-permission-required')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.config.mockResolvedValue({
    linkbacksEnabled: true,
    cancelClosesPullRequests: true,
    primaryRepositoryId: 'repo1',
  })
  mocks.findLinkback.mockResolvedValue(null)
  mocks.getPr.mockResolvedValue({
    id: 'cpr_1',
    number: 8,
    repositoryId: 'repo1',
  })
  mocks.getConnection.mockResolvedValue(connection)
  mocks.resolveTenant.mockResolvedValue({ id: 't1' })
  mocks.resolveOrg.mockResolvedValue('org1')
  mocks.retrieveIssue.mockResolvedValue({
    data: {
      id: 'iss_1',
      identifier: 'PROJ-1',
      projectId: 'prj',
      teamId: null,
      branchName: 'proj-1-fix',
    },
    error: null,
  })
})

const linkback = () =>
  actions.postLinkback({
    tenantId: 't1',
    issueId: 'iss_1',
    projectId: 'prj',
    codePullRequestId: 'cpr_1',
  })

describe('postLinkback', () => {
  it('is off by default', async () => {
    mocks.config.mockResolvedValue(null)
    expect(await linkback()).toEqual({
      status: 'skipped',
      reason: 'linkbacks-disabled',
    })
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('posts only the identifier behind a hidden marker and records it', async () => {
    const createComment = vi.fn().mockResolvedValue('900')
    mocks.provider.mockResolvedValue({
      findCommentWithMarker: vi.fn().mockResolvedValue(null),
      createComment,
    })
    expect(await linkback()).toEqual({ status: 'done' })
    const body = createComment.mock.calls[0]![1] as string
    expect(body).toContain('<!-- 876-linkback:iss_1 -->')
    expect(body).toContain('PROJ-1')
    expect(mocks.saveLinkback).toHaveBeenCalledWith(
      expect.objectContaining({ commentId: '900', workItemId: 'iss_1' })
    )
  })

  it('is idempotent per pull request and Issue, and recovers a lost row from the marker', async () => {
    mocks.findLinkback.mockResolvedValue({ commentId: '1' })
    expect(await linkback()).toEqual({
      status: 'skipped',
      reason: 'already-posted',
    })
    mocks.findLinkback.mockResolvedValue(null)
    const createComment = vi.fn()
    mocks.provider.mockResolvedValue({
      findCommentWithMarker: vi.fn().mockResolvedValue('55'),
      createComment,
    })
    expect(await linkback()).toEqual({ status: 'done' })
    expect(createComment).not.toHaveBeenCalled()
    expect(mocks.saveLinkback).toHaveBeenCalledWith(
      expect.objectContaining({ commentId: '55' })
    )
  })

  it('returns a typed non-retrying outcome when GitHub permission is missing', async () => {
    mocks.provider.mockResolvedValue({
      findCommentWithMarker: vi.fn().mockRejectedValue(permission()),
      createComment: vi.fn(),
    })
    expect(await linkback()).toEqual({ status: 'permission-denied' })
  })

  it('does not call the provider for a removed installation', async () => {
    mocks.getConnection.mockResolvedValue({
      ...connection,
      installation: { state: 'removed' },
    })
    expect(await linkback()).toEqual({ status: 'integration-removed' })
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('rethrows transient provider errors so the event retries', async () => {
    mocks.provider.mockResolvedValue({
      findCommentWithMarker: vi
        .fn()
        .mockRejectedValue(
          new GitHubProviderError('projects/github-rate-limited')
        ),
      createComment: vi.fn(),
    })
    await expect(linkback()).rejects.toThrow()
  })
})

describe('closePullRequestsOnCancel', () => {
  const run = () =>
    actions.closePullRequestsOnCancel({
      tenantId: 't1',
      issueId: 'iss_1',
      projectId: 'prj',
    })
  it('is off by default', async () => {
    mocks.config.mockResolvedValue({ cancelClosesPullRequests: false })
    expect(await run()).toEqual({
      status: 'skipped',
      reason: 'cancel-closes-disabled',
    })
  })
  it('closes only pull requests the repository query reports as solely linked', async () => {
    mocks.exclusive.mockResolvedValue([
      { id: 'cpr_1', number: 8, repositoryId: 'repo1' },
    ])
    const closePullRequest = vi.fn().mockResolvedValue(undefined)
    mocks.provider.mockResolvedValue({ closePullRequest })
    expect(await run()).toMatchObject({ status: 'done' })
    expect(closePullRequest).toHaveBeenCalledWith(8)
  })
  it('stops with a typed outcome on a permission failure', async () => {
    mocks.exclusive.mockResolvedValue([
      { id: 'cpr_1', number: 8, repositoryId: 'repo1' },
      { id: 'cpr_2', number: 9, repositoryId: 'repo1' },
    ])
    const closePullRequest = vi.fn().mockRejectedValue(permission())
    mocks.provider.mockResolvedValue({ closePullRequest })
    expect(await run()).toEqual({ status: 'permission-denied' })
    expect(closePullRequest).toHaveBeenCalledTimes(1)
  })
})

describe('createIssueBranch', () => {
  it('creates from the default branch, links it as generated and audits', async () => {
    const createBranch = vi.fn().mockResolvedValue({ sha: 'a'.repeat(40) })
    mocks.provider.mockResolvedValue({
      repository: { fullName: 'org/repo', defaultBranch: 'main' },
      createBranch,
    })
    const result = await actions.createIssueBranch('org1', 'PROJ-1', 'usr_1')
    expect(result.error).toBeNull()
    expect(createBranch).toHaveBeenCalledWith('proj-1-fix', 'main')
    expect(mocks.link).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryId: 'repo1' }),
      expect.objectContaining({
        generated: true,
        actorUserId: 'usr_1',
        triggerOnCreate: 'development.branch.created',
      })
    )
    expect(mocks.activity).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'issue.branch_created',
        issueId: 'iss_1',
      })
    )
  })

  it('is blocked on a removed installation with the typed error', async () => {
    mocks.getConnection.mockResolvedValue({ ...connection, removedAt: 5n })
    const result = await actions.createIssueBranch('org1', 'PROJ-1', 'usr_1')
    expect(result.error?.code).toBe('projects/github-integration-removed')
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('requires a repository when none is configured, and surfaces an existing branch', async () => {
    mocks.config.mockResolvedValue(null)
    expect(
      (await actions.createIssueBranch('org1', 'PROJ-1', 'usr_1')).error?.code
    ).toBe('projects/github-repository-selection-required')
    mocks.config.mockResolvedValue({ primaryRepositoryId: 'repo1' })
    mocks.provider.mockResolvedValue({
      repository: { fullName: 'org/repo', defaultBranch: 'main' },
      createBranch: vi
        .fn()
        .mockRejectedValue(
          new GitHubProviderError('projects/github-branch-exists')
        ),
    })
    expect(
      (await actions.createIssueBranch('org1', 'PROJ-1', 'usr_1')).error?.code
    ).toBe('projects/github-branch-exists')
  })
})
