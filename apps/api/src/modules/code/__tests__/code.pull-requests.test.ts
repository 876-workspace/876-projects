import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  attach: vi.fn(),
  link: vi.fn(),
  emit: vi.fn(),
  notify: vi.fn(),
}))
vi.mock('../code.repository.js', () => ({
  upsertPullRequest: mocks.upsert,
}))
vi.mock('../code.notifications.js', () => ({
  notifyPullRequestEvents: mocks.notify,
}))
vi.mock('../code.check-evidence.js', () => ({ recordCheckEvidence: vi.fn() }))
vi.mock('../../external-work-items/index.js', () => ({}))
vi.mock('../../development-links/index.js', async (original) => ({
  ...(await original<typeof import('../../development-links/index.js')>()),
  linkGitHubDevelopmentObject: mocks.link,
  emitPullRequestTriggers: mocks.emit,
  attachCodePullRequestToLinks: mocks.attach,
}))

import { recordPullRequest } from '../code.pull-requests.js'

const connection = {
  tenantId: 't1',
  repositoryId: 'repo1',
  fullName: 'org/repo',
}
const merged = {
  id: 'cpr_1',
  number: 9,
  url: 'https://github.com/org/repo/pull/9',
  title: 'PROJ-1',
  state: 'merged',
  draft: false,
  headBranch: 'proj-1',
  baseBranch: 'main',
  reviewState: 'NONE',
  checksState: 'UNKNOWN',
  mergeableState: null,
}
const snapshot = { url: merged.url, number: 9 } as never

beforeEach(() => vi.resetAllMocks())

describe('recordPullRequest retry', () => {
  it('re-links and emits the merge persisted with the state although the stored state no longer shows a transition', async () => {
    // The retry sees before === after, because the first attempt committed the
    // state and then failed while linking.
    mocks.upsert.mockResolvedValue({
      row: merged,
      applied: true,
      before: {
        state: 'merged',
        draft: false,
        reviewState: 'NONE',
        checksState: 'UNKNOWN',
        mergeableState: null,
      },
      triggers: ['development.pull-request.merged'],
    })
    await recordPullRequest(connection, snapshot, { deliveryId: 'd1' })
    expect(mocks.link).toHaveBeenCalledOnce()
    expect(mocks.emit).toHaveBeenCalledWith(
      expect.anything(),
      merged,
      ['development.pull-request.merged'],
      expect.objectContaining({ deliveryId: 'd1' })
    )
  })

  it('derives the transition itself when no delivery persisted one', async () => {
    mocks.upsert.mockResolvedValue({
      row: merged,
      applied: true,
      before: {
        state: 'open',
        draft: false,
        reviewState: 'NONE',
        checksState: 'UNKNOWN',
        mergeableState: null,
      },
    })
    await recordPullRequest(connection, snapshot)
    expect(mocks.emit.mock.calls[0]![2]).toContain(
      'development.pull-request.merged'
    )
  })
})
