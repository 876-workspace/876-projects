import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  applyMergedPullRequest: vi.fn(),
}))
const issues = vi.hoisted(() => ({ advanceForDeliverySafely: vi.fn() }))
const autoClose = vi.hoisted(() => ({ closeRunsForIssuesSafely: vi.fn() }))

vi.mock('../development-links.repository.js', () => mocks)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../delivery/delivery.run-auto-close.js', () => autoClose)
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: vi.fn().mockResolvedValue('org_1'),
}))

const github = await import('../development-links.github.js')

function payload(overrides: Record<string, unknown> = {}) {
  return {
    action: 'closed',
    installation: { id: 7 },
    repository: { id: 88 },
    pull_request: {
      number: 832,
      merged: true,
      html_url: 'https://github.com/example-org/876/pull/832',
      merge_commit_sha: 'b'.repeat(40),
      head: { sha: 'a'.repeat(40) },
      ...overrides,
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.applyMergedPullRequest.mockResolvedValue({
    updated: 1,
    runIds: ['imprun_1'],
    doneIssueIds: [],
  })
})

describe('reconcileSignedMerge', () => {
  it('applies the merge and returns deduplicated linked Runs', async () => {
    mocks.applyMergedPullRequest.mockResolvedValue({
      updated: 3,
      runIds: ['imprun_1', 'imprun_1', null, 'imprun_2'],
      doneIssueIds: [],
    })
    const result = await github.reconcileSignedMerge(
      'tenant1',
      'repo1',
      'example-org/876',
      payload({ base: { sha: 'c'.repeat(40) } })
    )
    expect(mocks.applyMergedPullRequest).toHaveBeenCalledWith(
      'tenant1',
      'repo1',
      'https://github.com/example-org/876/pull/832',
      'a'.repeat(40),
      'b'.repeat(40),
      'c'.repeat(40)
    )
    // Link-only rows (null Run) stay link-only; one Docs call per Run.
    expect(result.runIds).toEqual(['imprun_1', 'imprun_2'])
    expect(result.updated).toBe(3)
    expect(result.event.pull_request.number).toBe(832)
  })

  it('moves Issues with a merged closing pull request to Done, with a system actor', async () => {
    mocks.applyMergedPullRequest.mockResolvedValue({
      updated: 1,
      runIds: [],
      doneIssueIds: ['iss_1'],
    })
    await github.reconcileSignedMerge(
      'tenant1',
      'repo1',
      'example-org/876',
      payload()
    )
    expect(issues.advanceForDeliverySafely).toHaveBeenCalledWith(
      'org_1',
      ['iss_1'],
      'done',
      { type: 'system', id: 'github-merge' }
    )
    expect(autoClose.closeRunsForIssuesSafely).toHaveBeenCalledWith('org_1', [
      'iss_1',
    ])
  })

  it('leaves Issues alone when the gate keeps none eligible', async () => {
    await github.reconcileSignedMerge(
      'tenant1',
      'repo1',
      'example-org/876',
      payload()
    )
    expect(issues.advanceForDeliverySafely).not.toHaveBeenCalled()
  })

  it('accepts receipts enqueued before the base revision existed', async () => {
    const result = await github.reconcileSignedMerge(
      'tenant1',
      'repo1',
      'example-org/876',
      payload()
    )
    expect(mocks.applyMergedPullRequest).toHaveBeenCalledWith(
      'tenant1',
      'repo1',
      expect.any(String),
      expect.any(String),
      expect.any(String),
      undefined
    )
    expect(result.event.pull_request.base).toBeUndefined()
  })

  it('rejects merges for a different repository before writing link state', async () => {
    await expect(
      github.reconcileSignedMerge(
        'tenant1',
        'repo1',
        'example-org/other',
        payload()
      )
    ).rejects.toBeInstanceOf(github.SignedMergeRepositoryMismatchError)
    expect(mocks.applyMergedPullRequest).not.toHaveBeenCalled()
  })

  it('rejects unmerged and malformed receipts without writing link state', async () => {
    await expect(
      github.reconcileSignedMerge(
        'tenant1',
        'repo1',
        'example-org/876',
        payload({ merged: false })
      )
    ).rejects.toThrow()
    await expect(
      github.reconcileSignedMerge('tenant1', 'repo1', 'example-org/876', {
        action: 'closed',
      })
    ).rejects.toThrow()
    expect(mocks.applyMergedPullRequest).not.toHaveBeenCalled()
  })
})
