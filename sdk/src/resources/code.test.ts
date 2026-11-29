import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'

const pullRequest = {
  object: 'code-pull-request',
  id: 'cpr_1',
  tenantId: 't1',
  repositoryId: 'repo_1',
  number: 7,
  url: 'https://github.com/org/repo/pull/7',
  title: 'PROJ-1',
  state: 'open',
  draft: false,
  author: { login: 'a', bot: false },
  authorLogin: 'a',
  baseBranch: 'main',
  headBranch: 'proj-1',
  headSha: 'a'.repeat(40),
  mergeCommitSha: null,
  mergeable: true,
  mergeableState: 'clean',
  stats: { additions: 1, deletions: 2, changedFiles: 3 },
  commentCount: 2,
  latestActivityAt: 10,
  reviewState: 'APPROVED',
  reviewers: [
    {
      login: 'r',
      kind: 'user',
      githubUserId: '1',
      bot: false,
      state: 'APPROVED',
      updatedAt: 9,
    },
  ],
  checksState: 'FAILING',
  checks: {
    state: 'FAILING',
    total: 2,
    pending: 0,
    failed: 1,
    headSha: 'a'.repeat(40),
    unresolved: [{ name: 'build', status: 'failing', url: null }],
  },
  previews: [],
  openedAt: 1,
  closedAt: null,
  mergedAt: null,
  lastEventAt: 10,
  lastSyncedAt: 11,
  updatedAt: 11,
}
function setup(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      headers: { 'content-type': 'application/json' },
    })
  )
  const client = createProjectsClient({
    baseUrl: 'https://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  return { client, fetch }
}

const summary = {
  ...pullRequest,
  provider: 'github',
  repository: { id: 'repo_1', owner: 'org', name: 'repo' },
  verification: { state: 'not_required' },
  readiness: {
    state: 'blocked',
    blockers: [{ code: 'checks-failing', message: 'Checks failing: build.' }],
    warnings: [],
  },
  merge: { enabled: false, available: false },
  stale: false,
  syncedAt: 11,
}

describe('code resource', () => {
  it('lists pull requests for an issue', async () => {
    const { client, fetch } = setup({
      object: 'list',
      data: [summary],
      has_more: false,
      total_count: null,
      url: '/x',
    })
    const result = await client.code.pullRequestsByIssue('org 1', 'PROJ-1')
    expect(result.data?.data[0]?.reviewState).toBe('APPROVED')
    expect(result.data?.data[0]?.readiness.blockers[0]?.code).toBe(
      'checks-failing'
    )
    const [url] = fetch.mock.calls[0] ?? []
    expect(String(url)).toBe(
      'https://projects.test/v1/organizations/org%201/issues/PROJ-1/code/pull-requests'
    )
  })

  it('lists repositories', async () => {
    const { client } = setup({
      object: 'list',
      data: [
        {
          object: 'code-repository',
          repositoryId: 'repo_1',
          githubRepositoryId: '88',
          installationId: '7',
          fullName: 'org/repo',
          defaultBranch: 'main',
          isPrivate: false,
          isArchived: false,
          enabled: true,
          removedAt: null,
          installationState: 'active',
        },
      ],
      has_more: false,
      total_count: null,
      url: '/x',
    })
    expect(
      (await client.code.listRepositories('org')).data?.data[0]?.fullName
    ).toBe('org/repo')
  })

  it('reconciles one pull request with POST', async () => {
    const { client, fetch } = setup(pullRequest)
    const result = await client.code.reconcilePullRequest('org', 'repo_1', 7)
    expect(result.data?.number).toBe(7)
    const [url, init] = fetch.mock.calls[0] ?? []
    expect(String(url)).toContain(
      '/code/repositories/repo_1/pull-requests/7/reconcile'
    )
    expect(init?.method).toBe('POST')
  })

  it('lists changed files with GET', async () => {
    const { client, fetch } = setup({
      object: 'pull-request-files',
      pullRequestNumber: 7,
      files: [
        {
          filename: 'a.ts',
          status: 'added',
          additions: 1,
          deletions: 0,
          previousFilename: null,
        },
      ],
      truncated: false,
      limit: 300,
    })
    const result = await client.code.pullRequestFiles('org', 'repo_1', 7)
    expect(result.data?.files[0]?.filename).toBe('a.ts')
    expect(String(fetch.mock.calls[0]?.[0])).toContain(
      '/code/repositories/repo_1/pull-requests/7/files'
    )
  })

  it('merges with POST and the expected head', async () => {
    const { client, fetch } = setup({
      merged: true,
      alreadyMerged: false,
      pullRequest: { ...summary, state: 'merged' },
    })
    const head = 'a'.repeat(40)
    const result = await client.code.mergePullRequest('org', 'repo_1', 7, {
      expectedHeadSha: head,
      method: 'squash',
    })
    expect(result.data?.merged).toBe(true)
    const [url, init] = fetch.mock.calls[0] ?? []
    expect(String(url)).toContain('/pull-requests/7/merge')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      expectedHeadSha: head,
      method: 'squash',
    })
  })

  it('rejects a malformed response', async () => {
    const { client } = setup({ ...pullRequest, reviewState: 'WEIRD' })
    const result = await client.code.reconcilePullRequest('org', 'repo_1', 7)
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('creates a branch and signals a copied branch with POST', async () => {
    const created = setup({
      object: 'projects.issue-branch',
      name: 'proj-1-fix',
      base: 'main',
      url: 'https://github.com/org/repo/tree/proj-1-fix',
      repositoryId: 'repo_1',
    })
    const branch = await created.client.code.createBranch('org', 'PROJ-1', {
      repositoryId: 'repo_1',
    })
    expect(branch.data?.name).toBe('proj-1-fix')
    const [url, init] = created.fetch.mock.calls[0] ?? []
    expect(String(url)).toBe(
      'https://projects.test/v1/organizations/org/issues/PROJ-1/code/branch'
    )
    expect(init?.method).toBe('POST')
    const copied = setup({
      object: 'projects.issue-branch-copied',
      name: 'proj-1-fix',
    })
    expect(
      (await copied.client.code.branchCopied('org', 'PROJ-1')).data?.name
    ).toBe('proj-1-fix')
    expect(String(copied.fetch.mock.calls[0]?.[0])).toContain(
      '/code/branch-copied'
    )
  })
})
