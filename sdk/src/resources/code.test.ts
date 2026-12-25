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

  it('rejects a malformed response', async () => {
    const { client } = setup({ ...pullRequest, reviewState: 'WEIRD' })
    const result = await client.code.reconcilePullRequest('org', 'repo_1', 7)
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })
})
