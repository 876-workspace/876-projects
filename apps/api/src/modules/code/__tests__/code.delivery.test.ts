import { beforeEach, describe, expect, it, vi } from 'vitest'

const HEAD = 'a'.repeat(40)
const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  getConnectionState: vi.fn(),
  findMergeEnabledConfig: vi.fn(),
  findUserLinkByUserId: vi.fn(),
  detail: vi.fn(),
  audit: vi.fn(),
  reconcile: vi.fn(),
  provider: vi.fn(),
  hasWriteAccess: vi.fn(),
  merge: vi.fn(),
  linked: vi.fn(),
  states: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../../development-links/index.js', () => ({
  listIssueCodePullRequestIds: vi.fn(),
}))
vi.mock('../code.repository.js', () => ({
  getConnectionState: mocks.getConnectionState,
  findMergeEnabledConfig: mocks.findMergeEnabledConfig,
  findUserLinkByUserId: mocks.findUserLinkByUserId,
  getPullRequestDetail: mocks.detail,
  recordMergeAudit: mocks.audit,
}))
vi.mock('../code.service.js', () => ({
  reconcilePullRequest: mocks.reconcile,
  listPullRequestFiles: vi.fn(async () => []),
}))
vi.mock('../code.verification.js', async (original) => ({
  ...(await original<typeof import('../code.verification.js')>()),
  listLinkedIssueIds: mocks.linked,
  loadVerificationStates: mocks.states,
}))
vi.mock('../../../providers/github/github-pull-requests.js', () => ({
  createGitHubCodeProvider: mocks.provider,
}))

import { GitHubProviderError } from '../../../providers/github/github-issues.js'
import { mergePullRequest } from '../code.delivery.js'

const connection = {
  tenantId: 't1',
  repositoryId: 'repo1',
  enabled: true,
  removedAt: null,
  installation: { state: 'active' },
}
const row = (over: Record<string, unknown> = {}) => ({
  id: 'cpr_1',
  tenantId: 't1',
  repositoryId: 'repo1',
  number: 9,
  url: 'https://github.com/org/repo/pull/9',
  title: 'T',
  state: 'open',
  draft: false,
  authorLogin: 'a',
  authorIsBot: false,
  headSha: HEAD,
  mergeableState: 'clean',
  reviewState: 'APPROVED',
  checksState: 'PASSING',
  checksTotal: 1,
  checksPending: 0,
  checksFailed: 0,
  checksHeadSha: HEAD,
  checksDetail: [],
  commentCount: 0,
  latestActivityAt: null,
  lastSyncedAt: BigInt(Math.floor(Date.now() / 1000)),
  lastEventAt: 1n,
  updatedAt: 1n,
  reviewers: [
    {
      login: 'ada',
      kind: 'user',
      bot: false,
      state: 'APPROVED',
      githubUserId: null,
      stateAt: 1n,
    },
  ],
  previews: [],
  ...over,
})
const input: { actorUserId: string | null; expectedHeadSha: string } = {
  actorUserId: 'u1',
  expectedHeadSha: HEAD,
}
const run = (over: Partial<typeof input> = {}) =>
  mergePullRequest('org', 'repo1', 9, { ...input, ...over })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 't1' })
  mocks.getConnectionState.mockResolvedValue(connection)
  mocks.findMergeEnabledConfig.mockResolvedValue({ projectId: 'p1' })
  mocks.findUserLinkByUserId.mockResolvedValue({ githubLogin: 'ada' })
  mocks.provider.mockResolvedValue({
    hasWriteAccess: mocks.hasWriteAccess,
    merge: mocks.merge,
  })
  mocks.hasWriteAccess.mockResolvedValue(true)
  mocks.merge.mockResolvedValue({ mergeCommitSha: 'c'.repeat(40) })
  mocks.reconcile.mockResolvedValue({ data: {}, error: null })
  mocks.detail.mockResolvedValue(row())
  mocks.linked.mockResolvedValue([])
  mocks.states.mockResolvedValue(new Map())
})

describe('mergePullRequest', () => {
  it('merges with the reconciled head as GitHub sha and audits it', async () => {
    const result = await run()
    expect(result.error).toBeNull()
    expect(mocks.merge).toHaveBeenCalledWith(9, HEAD, 'merge')
    expect(mocks.audit).toHaveBeenCalledTimes(1)
    const audit = mocks.audit.mock.calls[0]?.[0]
    expect(audit).toMatchObject({
      actorUserId: 'u1',
      pullRequestId: 'cpr_1',
      eventType: 'code.pull_request.merged',
    })
    expect(audit.metadata.headSha).toBe(HEAD)
    expect(JSON.stringify(audit)).not.toMatch(/token/i)
  })

  it('rejects another tenant before touching GitHub', async () => {
    mocks.resolveTenant.mockResolvedValue({ id: 't2' })
    mocks.getConnectionState.mockResolvedValue(null)
    const result = await run()
    expect(result.error?.code).toBe('projects/github-repository-not-connected')
    expect(mocks.getConnectionState).toHaveBeenCalledWith('t2', 'repo1')
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('is off unless the project enabled it', async () => {
    mocks.findMergeEnabledConfig.mockResolvedValue(null)
    expect((await run()).error?.code).toBe('projects/github-merge-disabled')
    expect(mocks.provider).not.toHaveBeenCalled()
  })

  it('needs a GitHub user link', async () => {
    mocks.findUserLinkByUserId.mockResolvedValue(null)
    expect((await run()).error?.code).toBe('projects/github-user-link-required')
    expect((await run({ actorUserId: null })).error?.code).toBe(
      'projects/github-user-link-required'
    )
    expect(mocks.merge).not.toHaveBeenCalled()
  })

  it('needs GitHub write permission for the linked login now', async () => {
    mocks.hasWriteAccess.mockResolvedValue(false)
    expect((await run()).error?.code).toBe(
      'projects/github-write-permission-required'
    )
    expect(mocks.hasWriteAccess).toHaveBeenCalledWith('ada')
    expect(mocks.merge).not.toHaveBeenCalled()
  })

  it('rejects a blocked pull request using server readiness', async () => {
    mocks.detail.mockResolvedValue(row({ mergeableState: 'dirty' }))
    const result = await run()
    expect(result.error?.code).toBe('projects/github-merge-blocked')
    expect(mocks.audit.mock.calls[0]?.[0].eventType).toBe(
      'code.pull_request.merge_rejected'
    )
    expect(mocks.merge).not.toHaveBeenCalled()
  })

  it('blocks when verification is required and pending', async () => {
    mocks.linked.mockResolvedValue(['i1'])
    mocks.states.mockResolvedValue(new Map([['i1', 'pending']]))
    expect((await run()).error?.code).toBe('projects/github-merge-blocked')
  })

  it('rejects a stale expected head', async () => {
    const result = await run({ expectedHeadSha: 'b'.repeat(40) })
    expect(result.error?.code).toBe('projects/github-merge-head-changed')
    expect(mocks.merge).not.toHaveBeenCalled()
  })

  it('maps a GitHub head conflict', async () => {
    mocks.merge.mockRejectedValue(
      new GitHubProviderError('projects/github-merge-head-changed')
    )
    expect((await run()).error?.code).toBe('projects/github-merge-head-changed')
  })

  it('maps GitHub 405 to a typed error', async () => {
    mocks.merge.mockRejectedValue(
      new GitHubProviderError('projects/github-merge-not-allowed')
    )
    expect((await run()).error?.code).toBe('projects/github-merge-not-allowed')
  })

  it('is idempotent when already merged', async () => {
    mocks.detail.mockResolvedValue(row({ state: 'merged' }))
    const result = await run()
    expect(result.data).toMatchObject({ merged: true, alreadyMerged: true })
    expect(mocks.merge).not.toHaveBeenCalled()
  })

  it('returns the typed error for a removed installation', async () => {
    mocks.getConnectionState.mockResolvedValue({
      ...connection,
      installation: { state: 'removed' },
    })
    expect((await run()).error?.code).toBe(
      'projects/github-integration-removed'
    )
    expect(mocks.provider).not.toHaveBeenCalled()
  })
})
