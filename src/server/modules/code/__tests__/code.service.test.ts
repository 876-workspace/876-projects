import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  getConnectionState: vi.fn(),
  provider: vi.fn(),
  upsert: vi.fn(),
  applyReview: vi.fn(),
  applyCheck: vi.fn(),
  detail: vi.fn(),
  detailById: vi.fn(),
  getProject: vi.fn(),
  isPrInProject: vi.fn(),
  updateRepos: vi.fn(),
  link: vi.fn(),
  attach: vi.fn(),
  createUserLink: vi.fn(),
  findLink: vi.fn(),
  rewrite: vi.fn(),
  metric: vi.fn(),
}))
vi.mock('../code.notifications.js', () => ({
  notifyPullRequestEvents: vi.fn(),
  notifyIntegrationDisconnected: vi.fn(),
}))
vi.mock('../../../platform/code-metrics.js', () => ({
  countCodeMetric: mocks.metric,
}))
vi.mock('../code.check-evidence.js', () => ({
  recordCheckEvidence: vi.fn(),
}))
// The real development-links module reaches back into Code through the GitHub
// sync (external-work-items -> code). Loaded while its own mock factory runs,
// that cycle hands Code the unmocked module, so the cycle is cut here.
vi.mock('../../external-work-items/index.js', () => ({}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../code.repository.js', () => ({
  getConnectionState: mocks.getConnectionState,
  upsertPullRequest: mocks.upsert,
  applyReview: mocks.applyReview,
  applyCheck: mocks.applyCheck,
  getPullRequestDetail: mocks.detail,
  getPullRequestDetailById: mocks.detailById,
  getProject: mocks.getProject,
  isPullRequestInProject: mocks.isPrInProject,
  updateRepositoryConnections: mocks.updateRepos,
  createUserLink: mocks.createUserLink,
  findUserLinkByGitHubId: mocks.findLink,
}))
vi.mock('../../development-links/index.js', async (original) => ({
  ...(await original<typeof import('../../development-links/index.js')>()),
  linkGitHubDevelopmentObject: mocks.link,
  emitPullRequestTriggers: vi.fn().mockResolvedValue(0),
  attachCodePullRequestToLinks: mocks.attach,
  rewriteGitHubLinkUrls: mocks.rewrite,
  listIssueCodePullRequestIds: vi.fn().mockResolvedValue([]),
}))
vi.mock(
  '../../../providers/github/github-pull-requests.js',
  async (original) => ({
    ...(await original<
      typeof import('../../../providers/github/github-pull-requests.js')
    >()),
    createGitHubCodeProvider: mocks.provider,
  })
)

import { GitHubProviderError } from '../../../providers/github/github-issues.js'
import { reconcilePullRequest, getProjectPullRequest } from '../code.service.js'
import { createUserLink, resolveUserByGitHubId } from '../code.user-links.js'

const connection = {
  tenantId: 't1',
  repositoryId: 'repo1',
  installationId: '7',
  githubRepositoryId: '88',
  fullName: 'org/repo',
  enabled: true,
  removedAt: null,
  installation: { state: 'active' },
}
const snapshot = {
  number: 9,
  url: 'https://github.com/org/repo/pull/9',
  title: 'PROJ-1',
  state: 'open' as const,
  draft: false,
  authorLogin: 'a',
  authorIsBot: false,
  baseBranch: 'main',
  headBranch: 'proj-1',
  headSha: 'a'.repeat(40),
  baseSha: 'b'.repeat(40),
  mergeCommitSha: null,
  additions: 1,
  deletions: 1,
  changedFiles: 1,
  requestedReviewers: [],
  requestedTeams: [],
  mergeable: true,
  mergeableState: 'clean',
  updatedAt: 100,
  openedAt: 1,
  closedAt: null,
  mergedAt: null,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 't1' })
  mocks.getConnectionState.mockResolvedValue(connection)
  mocks.upsert.mockResolvedValue({
    row: { ...snapshot, id: 'cpr_1', headBranch: 'proj-1', state: 'open' },
    applied: true,
  })
  mocks.detail.mockResolvedValue({
    id: 'cpr_1',
    tenantId: 't1',
    repositoryId: 'repo1',
    number: 9,
    url: snapshot.url,
    reviewers: [],
    checks: [],
    previews: [],
    checksDetail: [],
    lastEventAt: 100n,
    updatedAt: 100n,
  })
  mocks.provider.mockResolvedValue({
    repository: {
      fullName: 'org/repo',
      defaultBranch: 'main',
      isPrivate: false,
      isArchived: false,
    },
    getPullRequest: vi.fn().mockResolvedValue({
      snapshot,
      bodyForMentionExtraction: 'Closes PROJ-1. private text',
    }),
    listReviews: vi.fn().mockResolvedValue([
      {
        id: '1',
        account: { login: 'r', githubUserId: '2', bot: false },
        state: 'APPROVED',
        submittedAt: 50,
      },
      { id: '2', account: null, state: 'APPROVED', submittedAt: 60 },
    ]),
    listChecks: vi.fn().mockResolvedValue({
      checks: [
        {
          kind: 'check-run',
          externalId: '1',
          name: 'build',
          url: null,
          headSha: snapshot.headSha,
          state: 'PASSING',
          observedAt: 90,
          pullRequestNumbers: [],
        },
      ],
      statuses: [],
    }),
  })
})

describe('reconcilePullRequest', () => {
  it('writes the PR, reviews and checks through the shared writers', async () => {
    const result = await reconcilePullRequest('org1', 'repo1', 9)
    expect(result.error).toBeNull()
    expect(mocks.upsert).toHaveBeenCalledWith(
      't1',
      'repo1',
      expect.objectContaining({ number: 9 }),
      { deliveryId: expect.stringMatching(/^reconcile-\d+-9$/) }
    )
    expect(mocks.link).toHaveBeenCalledWith(
      expect.objectContaining({ fullName: 'org/repo' }),
      expect.objectContaining({
        references: expect.arrayContaining([
          { identifier: 'PROJ-1', tier: 'closing', source: 'body-keyword' },
        ]),
        codePullRequestId: 'cpr_1',
      })
    )
    expect(JSON.stringify(mocks.link.mock.calls)).not.toContain('private text')
    // Only the review with an account is applied.
    expect(mocks.applyReview).toHaveBeenCalledTimes(1)
    expect(mocks.applyCheck).toHaveBeenCalledWith(
      't1',
      'repo1',
      [9],
      expect.objectContaining({ name: 'build', state: 'PASSING' })
    )
  })

  it('counts reconcile.repaired only when stored state changed', async () => {
    const stored = await mocks.detail()
    mocks.detail.mockResolvedValue({ ...stored, updatedAt: 200n })
    await reconcilePullRequest('org1', 'repo1', 9)
    expect(mocks.metric).not.toHaveBeenCalled()

    mocks.detail
      .mockResolvedValueOnce(stored)
      .mockResolvedValueOnce({ ...stored, checksState: 'FAILING' })
    await reconcilePullRequest('org1', 'repo1', 9)
    expect(mocks.metric).toHaveBeenCalledWith(
      'reconcile.repaired',
      expect.any(Object)
    )
  })

  it('is blocked for a removed repository without calling the provider', async () => {
    mocks.getConnectionState.mockResolvedValue({
      ...connection,
      enabled: false,
      removedAt: 5n,
    })
    const result = await reconcilePullRequest('org1', 'repo1', 9)
    expect(result.error?.code).toBe('projects/github-integration-removed')
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('is blocked for a suspended installation', async () => {
    mocks.getConnectionState.mockResolvedValue({
      ...connection,
      installation: { state: 'suspended' },
    })
    expect((await reconcilePullRequest('org1', 'repo1', 9)).error?.code).toBe(
      'projects/github-integration-removed'
    )
  })

  it('surfaces rate limits and missing PRs as typed errors', async () => {
    mocks.provider.mockRejectedValue(
      new GitHubProviderError('projects/github-rate-limited')
    )
    expect((await reconcilePullRequest('org1', 'repo1', 9)).error?.code).toBe(
      'projects/github-rate-limited'
    )
  })

  it('rejects an unknown tenant', async () => {
    mocks.resolveTenant.mockResolvedValue(null)
    expect((await reconcilePullRequest('org1', 'repo1', 9)).error?.code).toBe(
      'projects/tenant-not-found'
    )
  })
})

describe('GitHub user links', () => {
  it('maps unique violations to a typed conflict', async () => {
    mocks.createUserLink.mockRejectedValue({ code: 'P2002' })
    const result = await createUserLink(
      'org1',
      { userId: 'u1', githubUserId: '10', githubLogin: 'octo' },
      'admin'
    )
    expect(result.error?.code).toBe('projects/github-user-link-conflict')
  })

  it('resolves a GitHub id to the linked user in one tenant', async () => {
    mocks.findLink.mockResolvedValue({ userId: 'u1' })
    expect(await resolveUserByGitHubId('t1', '10')).toBe('u1')
    expect(mocks.findLink).toHaveBeenCalledWith('t1', '10')
    mocks.findLink.mockResolvedValue(null)
    expect(await resolveUserByGitHubId('t1', '11')).toBeNull()
  })
})

describe('getProjectPullRequest', () => {
  it('rejects an unknown tenant', async () => {
    mocks.resolveTenant.mockResolvedValue(null)
    const result = await getProjectPullRequest('org_unknown', 'prj_1', 'pr_1')
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })

  it('rejects an unknown project', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 't1' })
    mocks.getProject.mockResolvedValue(null)
    const result = await getProjectPullRequest('org_1', 'prj_missing', 'pr_1')
    expect(result.error?.code).toBe('projects/project-not-found')
  })

  it('rejects a missing pull request', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 't1' })
    mocks.getProject.mockResolvedValue({ id: 'prj_1' })
    mocks.detailById.mockResolvedValue(null)
    const result = await getProjectPullRequest('org_1', 'prj_1', 'pr_missing')
    expect(result.error?.code).toBe('projects/github-pull-request-not-found')
  })

  it('refuses cross-project pull request reads when PR is not in the project', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 't1' })
    mocks.getProject.mockResolvedValue({ id: 'prj_1' })
    mocks.detailById.mockResolvedValue({
      id: 'pr_other_project',
      tenantId: 't1',
      repositoryId: 'repo_other',
      number: 99,
      url: 'https://github.com/org/repo/pull/99',
      title: 'Secret PR',
      state: 'open',
      draft: false,
      authorLogin: 'alice',
      authorIsBot: false,
      reviewState: 'APPROVED',
      checksState: 'PASSING',
      checksTotal: 3,
      checksPending: 0,
      checksFailed: 0,
      checksDetail: [],
      reviewers: [],
      checks: [],
    })
    mocks.isPrInProject.mockResolvedValue(false)

    const result = await getProjectPullRequest(
      'org_1',
      'prj_1',
      'pr_other_project'
    )
    expect(result.error?.code).toBe('projects/github-pull-request-not-found')
  })

  it('reads pull request with state, reviewState, check rollup and reviewers without diffs or comments', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 't1' })
    mocks.getProject.mockResolvedValue({ id: 'prj_1' })
    mocks.detailById.mockResolvedValue({
      id: 'pr_export_queue',
      tenantId: 't1',
      repositoryId: 'repo_1',
      number: 42,
      url: 'https://github.com/org/repo/pull/42',
      title: 'Queue exports',
      state: 'open',
      draft: false,
      authorLogin: 'alice',
      authorIsBot: false,
      baseBranch: 'main',
      headBranch: 'feat/queue',
      headSha: 'abc1234',
      mergeCommitSha: null,
      mergeable: true,
      mergeableState: 'clean',
      additions: 150,
      deletions: 20,
      changedFiles: 4,
      commentCount: 5,
      latestActivityAt: BigInt(1700000000),
      reviewState: 'APPROVED',
      checksState: 'PASSING',
      checksTotal: 2,
      checksPending: 0,
      checksFailed: 0,
      checksDetail: [],
      reviewers: [
        {
          login: 'bob',
          kind: 'user',
          githubUserId: 'u2',
          bot: false,
          state: 'APPROVED',
          stateAt: BigInt(1700000000),
        },
      ],
      checks: [
        {
          name: 'typecheck',
          state: 'PASSING',
          url: 'https://ci/1',
        },
      ],
      previews: [],
    })
    mocks.isPrInProject.mockResolvedValue(true)

    const result = await getProjectPullRequest(
      'org_1',
      'prj_1',
      'pr_export_queue'
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      id: 'pr_export_queue',
      number: 42,
      state: 'open',
      reviewState: 'APPROVED',
      checksState: 'PASSING',
      checks: {
        state: 'PASSING',
        total: 2,
        pending: 0,
        failed: 0,
      },
      reviewers: [
        expect.objectContaining({
          login: 'bob',
          state: 'APPROVED',
        }),
      ],
    })
    // Crucial security invariant: no diffs, no review or comment text
    expect(result.data).not.toHaveProperty('diff')
    expect(result.data).not.toHaveProperty('patch')
    expect(result.data).not.toHaveProperty('commentBodies')
  })
})
