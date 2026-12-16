import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PullRequestSummary } from '@876/projects/code'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  merge: vi.fn(),
  files: vi.fn(),
  routerRefresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.routerRefresh }),
}))
vi.mock('@/lib/client', () => ({
  client: {
    code: { refresh: mocks.refresh, merge: mocks.merge, files: mocks.files },
  },
}))

import { PullRequestCard } from './issue-pull-request-card'

const HEAD = 'a'.repeat(40)
function pr(over: Partial<PullRequestSummary> = {}): PullRequestSummary {
  return {
    object: 'code-pull-request',
    id: 'cpr_1',
    tenantId: 't',
    repositoryId: 'repo_1',
    number: 7,
    url: 'https://github.com/org/repo/pull/7',
    title: 'Add thing',
    state: 'open',
    draft: false,
    author: null,
    authorLogin: null,
    baseBranch: 'main',
    headBranch: 'x',
    headSha: HEAD,
    mergeCommitSha: null,
    mergeable: true,
    mergeableState: 'clean',
    stats: { additions: 4, deletions: 2, changedFiles: 3 },
    commentCount: 2,
    latestActivityAt: 1_700_000_000,
    reviewState: 'APPROVED',
    reviewers: [
      {
        login: 'ada',
        kind: 'user',
        githubUserId: '1',
        bot: false,
        state: 'APPROVED',
        updatedAt: 1,
      },
    ],
    checksState: 'PASSING',
    checks: {
      state: 'PASSING',
      total: 1,
      pending: 0,
      failed: 0,
      headSha: HEAD,
      unresolved: [],
    },
    previews: [],
    openedAt: 1,
    closedAt: null,
    mergedAt: null,
    lastEventAt: 1,
    lastSyncedAt: 1,
    updatedAt: 1,
    provider: 'github',
    repository: { id: 'repo_1', owner: 'org', name: 'repo' },
    verification: { state: 'pending' },
    readiness: {
      state: 'blocked',
      blockers: [
        {
          code: 'verification-pending',
          message:
            'Verification in 876 is required before merging and is not complete.',
        },
      ],
      warnings: [],
    },
    merge: { enabled: true, available: false },
    stale: false,
    syncedAt: 1,
    ...over,
  }
}

beforeEach(() => vi.resetAllMocks())

describe('PullRequestCard', () => {
  it('separates GitHub approval from 876 verification with text labels', () => {
    render(<PullRequestCard pullRequest={pr()} />)
    expect(screen.getByText('Approved in GitHub')).toBeInTheDocument()
    expect(screen.getByText('Verification pending in 876')).toBeInTheDocument()
    expect(screen.queryByText('Verified in 876')).not.toBeInTheDocument()
    expect(screen.getByText('Blocked (1)')).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: /Open in GitHub/ })[0]
    ).toHaveAttribute('href', 'https://github.com/org/repo/pull/7')
  })

  it('shows blockers, failing checks and reviewers when expanded, with no merge button', () => {
    render(
      <PullRequestCard
        pullRequest={pr({
          checks: {
            state: 'FAILING',
            total: 2,
            pending: 0,
            failed: 1,
            headSha: HEAD,
            unresolved: [
              { name: 'lint', status: 'failing', url: 'https://ci.test/lint' },
            ],
          },
        })}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(screen.getByText(/required before merging/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'lint' })).toHaveAttribute(
      'href',
      'https://ci.test/lint'
    )
    expect(screen.getByText(/@ada: approved/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Merge pull request' })
    ).not.toBeInTheDocument()
  })

  it('shows a stale indicator and refreshes on demand', async () => {
    mocks.refresh.mockResolvedValue({ data: {}, error: null })
    render(<PullRequestCard pullRequest={pr({ stale: true })} />)
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh from GitHub' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledWith('repo_1', 7))
    await waitFor(() => expect(mocks.routerRefresh).toHaveBeenCalled())
  })

  it('merges only after confirmation and sends the displayed head', async () => {
    mocks.merge.mockResolvedValue({ data: {}, error: null })
    render(
      <PullRequestCard
        pullRequest={pr({
          verification: { state: 'passed' },
          readiness: { state: 'ready', blockers: [], warnings: [] },
          merge: { enabled: true, available: true },
        })}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Merge pull request' }))
    expect(mocks.merge).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm merge' }))
    await waitFor(() =>
      expect(mocks.merge).toHaveBeenCalledWith('repo_1', 7, {
        expectedHeadSha: HEAD,
      })
    )
  })

  it('shows the server error when merge is rejected', async () => {
    mocks.merge.mockResolvedValue({
      data: null,
      error: { message: 'The pull request changed since you loaded it.' },
    })
    render(
      <PullRequestCard
        pullRequest={pr({
          readiness: { state: 'ready', blockers: [], warnings: [] },
          merge: { enabled: true, available: true },
        })}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Merge pull request' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm merge' }))
    expect(
      await screen.findByText(/changed since you loaded it/)
    ).toBeInTheDocument()
  })

  it('offers no changed file list while git diffs are off', () => {
    render(<PullRequestCard pullRequest={pr()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(
      screen.queryByRole('button', { name: 'Show changed files' })
    ).not.toBeInTheDocument()
  })

  it('loads changed files on demand and flags truncation', async () => {
    mocks.files.mockResolvedValue({
      data: {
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
        truncated: true,
        limit: 300,
      },
      error: null,
    })
    render(<PullRequestCard pullRequest={pr()} showDiffs />)
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(mocks.files).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Show changed files' }))
    expect(await screen.findByText(/a\.ts/)).toBeInTheDocument()
    expect(screen.getByText(/first 300 files/)).toBeInTheDocument()
  })
})
