import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveOrganizationId: vi.fn(), retrieveIssue: vi.fn(), upsertGitHub: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({ resolveOrganizationId: mocks.resolveOrganizationId }))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.retrieveIssue }))
vi.mock('../development-links.repository.js', () => ({ upsertGitHub: mocks.upsertGitHub }))

const { linkGitHubDevelopmentObject } = await import('../development-links.webhook.js')
const connection = { tenantId: 'tenant_1', repositoryId: 'repo_1', fullName: '876/repo' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveOrganizationId.mockResolvedValue('org_1')
  mocks.retrieveIssue.mockResolvedValue({ data: { id: 'iss_34' }, error: null })
  mocks.upsertGitHub.mockResolvedValue({ id: 'devl_1' })
})

describe('linkGitHubDevelopmentObject', () => {
  it('links an opened PR to the issue in its repository tenant and requests an outbox event', async () => {
    const count = await linkGitHubDevelopmentObject(connection, {
      kind: 'pull-request', url: 'https://github.com/876/repo/pull/8', externalId: '8',
      label: 'PROJ-34 review', state: 'open', title: 'PROJ-34 review', draft: true,
      trigger: 'development.pull-request.opened',
    })
    expect(count).toBe(1)
    expect(mocks.retrieveIssue).toHaveBeenCalledWith('org_1', 'PROJ-34')
    expect(mocks.upsertGitHub).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant_1', workItemId: 'iss_34', repositoryId: 'repo_1', metadata: { source: 'github-webhook', draft: true } }),
      'org_1', 'development.pull-request.opened'
    )
  })

  it('requests the merged event and rejects objects outside the connected repository', async () => {
    await linkGitHubDevelopmentObject(connection, {
      kind: 'pull-request', url: 'https://github.com/876/repo/pull/8', externalId: '8',
      label: 'Review', state: 'merged', branch: 'proj-34-work',
      trigger: 'development.pull-request.merged',
    })
    expect(mocks.upsertGitHub).toHaveBeenCalledWith(expect.objectContaining({ state: 'merged' }), 'org_1', 'development.pull-request.merged')
    expect(await linkGitHubDevelopmentObject(connection, {
      kind: 'commit', url: 'https://github.com/other/repo/commit/abc', externalId: 'abc', label: 'PROJ-34', mentions: ['PROJ-34'],
    })).toBe(0)
    expect(mocks.upsertGitHub).toHaveBeenCalledTimes(1)
  })

  it('does not link identifiers that do not resolve in the owning tenant', async () => {
    mocks.retrieveIssue.mockResolvedValue({ data: null, error: { code: 'projects/issue-not-found' } })
    expect(await linkGitHubDevelopmentObject(connection, {
      kind: 'branch', url: 'https://github.com/876/repo/tree/proj-34-work',
      externalId: 'proj-34-work', label: 'proj-34-work', branch: 'proj-34-work',
    })).toBe(0)
    expect(mocks.upsertGitHub).not.toHaveBeenCalled()
  })

  it('keeps old URLs out and new URLs in after the connection is renamed', async () => {
    const renamed = { ...connection, fullName: '876/renamed' }
    const object = {
      kind: 'pull-request' as const, externalId: '8', label: 'PROJ-34', title: 'PROJ-34', state: 'open' as const,
    }
    expect(await linkGitHubDevelopmentObject(renamed, { ...object, url: 'https://github.com/876/repo/pull/8' })).toBe(0)
    expect(await linkGitHubDevelopmentObject(renamed, { ...object, url: 'https://github.com/876/renamed/pull/8', codePullRequestId: 'cpr_1' })).toBe(1)
    expect(mocks.upsertGitHub).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://github.com/876/renamed/pull/8', codePullRequestId: 'cpr_1' }),
      'org_1', undefined
    )
  })
})
