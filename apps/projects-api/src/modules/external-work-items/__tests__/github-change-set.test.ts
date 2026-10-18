import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  observe: vi.fn(),
  link: vi.fn(),
  connection: vi.fn(),
  record: vi.fn(),
}))
vi.mock('../../../providers/github-issues.js', () => ({
  observeGitHubPullRequest: mocks.observe,
}))
vi.mock('../../development-links/index.js', () => ({
  findRunPullRequest: mocks.link,
}))
vi.mock('../../software/index.js', () => ({
  recordObservedRunChange: mocks.record,
}))
vi.mock('../external-work-items.repository.js', () => ({
  getConnection: mocks.connection,
}))
const { refreshRunChangeSet } = await import('../github-change-set.js')
const snapshot = {
  headRevision: 'head',
  baseRevision: 'base',
  paths: [{ path: 'b.ts', status: 'modified' }],
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.link.mockResolvedValue({
    repositoryId: 'repo',
    url: 'https://github.com/org/repo/pull/12',
  })
  mocks.connection.mockResolvedValue({ fullName: 'org/repo' })
  mocks.observe.mockResolvedValue(snapshot)
})
afterEach(() => vi.useRealTimers())
describe('trusted PR scope refresh', () => {
  it('caches the provider-observed head and complete path set', async () => {
    expect(await refreshRunChangeSet('tenant', 'run', 'repo')).toEqual({
      warning: null,
    })
    expect(mocks.record).toHaveBeenCalledWith('tenant', 'run', 'repo', snapshot)
    expect(mocks.observe).toHaveBeenCalledWith(
      { fullName: 'org/repo' },
      12,
      expect.any(AbortSignal)
    )
  })
  it('refuses a URL outside the connected repository', async () => {
    mocks.link.mockResolvedValue({
      repositoryId: 'repo',
      url: 'https://github.com/other/repo/pull/12',
    })
    expect((await refreshRunChangeSet('tenant', 'run')).warning).toContain(
      'does not match'
    )
    expect(mocks.observe).not.toHaveBeenCalled()
    expect(mocks.record).not.toHaveBeenCalled()
  })
  it('bounds a stalled observation and never stores a partial result', async () => {
    vi.useFakeTimers()
    mocks.observe.mockImplementation(() => new Promise(() => {}))
    const result = refreshRunChangeSet('tenant', 'run')
    await vi.advanceTimersByTimeAsync(10001)
    expect((await result).warning).toContain('timed out')
    expect(mocks.record).not.toHaveBeenCalled()
  })
  it('keeps persistence failures observable', async () => {
    mocks.record.mockRejectedValue(new Error('database unavailable'))
    await expect(refreshRunChangeSet('tenant', 'run')).rejects.toThrow(
      'database unavailable'
    )
  })
})
