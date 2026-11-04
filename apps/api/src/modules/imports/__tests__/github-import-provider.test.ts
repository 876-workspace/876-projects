import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const state: { job: Record<string, any> | null } = { job: null }
  return {
    state,
    provider: { listIssues: vi.fn(), listIssueComments: vi.fn() },
    db: {
      prisma: {
        gitHubRepositoryConnection: { findFirst: vi.fn() },
        gitHubUserLink: { findMany: vi.fn() },
      },
    },
    syncConfig: vi.fn(),
    repository: {
      createJob: vi.fn(async (data: Record<string, any>) => {
        state.job = { ...data }
        return state.job
      }),
      retrieveJob: vi.fn(async () => state.job),
      appendFetchPage: vi.fn(
        async (
          _tenantId: string,
          _jobId: string,
          page: Record<string, any>,
          progress: Record<string, any>
        ) => {
          state.job = {
            ...state.job,
            rowCount: page.rowCount,
            bundle: page.bundle,
            preview: page.preview,
            fetchStatus: progress.fetchStatus,
            ...(progress.fetchCursor === undefined
              ? {}
              : { fetchCursor: progress.fetchCursor }),
            pausedUntil: progress.pausedUntil,
          }
          return state.job
        }
      ),
      updateFetchProgress: vi.fn(
        async (_t: string, _j: string, progress: Record<string, any>) => {
          state.job = {
            ...state.job,
            fetchStatus: progress.fetchStatus,
            pausedUntil: progress.pausedUntil,
          }
          return state.job
        }
      ),
    },
  }
})

class RateLimited extends Error {
  readonly code = 'projects/github-rate-limited'
  constructor(readonly resetAt: number | null) {
    super('rate')
  }
}

vi.mock('../../../db/index.js', () => h.db)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'ten_1' })),
}))
vi.mock('../../../providers/github/github-issues.js', () => ({
  createGitHubIssueProvider: vi.fn(async () => h.provider),
  GitHubProviderError: RateLimited,
}))
vi.mock('../../external-work-items/index.js', () => ({
  getRepositorySyncConfig: h.syncConfig,
}))
vi.mock('../imports.repository.js', () => h.repository)
vi.mock('../imports.service.js', () => ({
  buildPreviewRows: (rows: unknown[], start: number) =>
    rows.map((_row, i) => ({
      rowIndex: start + i,
      kind: 'work-item',
      title: 't',
      valid: true,
      errors: [],
      warnings: [],
    })),
  importRowExternalRef: () => null,
}))

const { startGitHubImport, resumeGitHubImport } =
  await import('../github-import-provider.js')

const issue = (n: number, state: 'open' | 'closed' = 'open') => ({
  externalId: `gh_${n}`,
  number: n,
  title: `Issue ${n}`,
  body: 'body',
  state,
  url: `https://github.com/o/r/issues/${n}`,
  labels: [],
})

beforeEach(() => {
  vi.clearAllMocks()
  h.state.job = null
  h.db.prisma.gitHubRepositoryConnection.findFirst.mockResolvedValue({
    tenantId: 'ten_1',
    repositoryId: 'repo_1',
  })
  h.db.prisma.gitHubUserLink.findMany.mockResolvedValue([])
  h.syncConfig.mockResolvedValue({
    policy: 'off',
    statusMappingEnabled: false,
    statusMappings: {},
  })
})

describe('GitHub import fetch', () => {
  it('pauses on a comment-fetch rate limit, keeps the cursor, and resumes the same job', async () => {
    h.provider.listIssues
      .mockResolvedValueOnce({
        issues: [issue(1), issue(2, 'closed')],
        hasMore: true,
        nextPage: 2,
      })
      .mockResolvedValueOnce({ issues: [issue(3)], hasMore: true, nextPage: 3 })
      // resume: page 2 again, then the last page
      .mockResolvedValueOnce({ issues: [issue(3)], hasMore: true, nextPage: 3 })
      .mockResolvedValueOnce({ issues: [issue(4)], hasMore: false })
    h.provider.listIssueComments
      .mockResolvedValueOnce([]) // issue 1
      .mockResolvedValueOnce([]) // issue 2
      .mockRejectedValueOnce(
        new RateLimited(Math.floor(Date.now() / 1000) + 600)
      ) // issue 3
      .mockResolvedValue([])

    const started = await startGitHubImport('org_1', {
      repositoryId: 'repo_1',
      includeComments: true,
    })

    // Page 1 was kept; page 2 hit the limit and was not kept.
    expect(started.error).toBeNull()
    expect(started.data?.fetchStatus).toBe('paused')
    expect(started.data?.rowCount).toBe(2)
    expect(started.data?.pausedUntil).toBeGreaterThan(Date.now() / 1000)
    expect(h.state.job?.fetchCursor).toMatchObject({ page: 2 })

    // Inside the rate-limit window: no GitHub call, same job returned.
    const calls = h.provider.listIssues.mock.calls.length
    const waiting = await resumeGitHubImport('org_1', started.data!.id)
    expect(waiting.data?.fetchStatus).toBe('paused')
    expect(h.provider.listIssues.mock.calls.length).toBe(calls)

    // Window passed: resume updates the existing job; no second createJob.
    h.state.job = { ...h.state.job, pausedUntil: 1n }
    const resumed = await resumeGitHubImport('org_1', started.data!.id)
    expect(h.repository.createJob).toHaveBeenCalledTimes(1)
    expect(resumed.data?.id).toBe(started.data?.id)
    expect(resumed.data?.fetchStatus).toBe('complete')
    expect(resumed.data?.rowCount).toBe(4)
    expect(h.provider.listIssues.mock.calls[2][0]).toMatchObject({ page: 2 })
  })

  it('keeps the default state for closed issues and flags the row when no mapping is configured', async () => {
    h.provider.listIssues.mockResolvedValueOnce({
      issues: [issue(1, 'closed')],
      hasMore: false,
    })
    const result = await startGitHubImport('org_1', { repositoryId: 'repo_1' })
    const rows = (h.state.job?.bundle as { rows: any[] }).rows
    expect(rows[0].workItem.status).toBe('todo')
    expect(rows[0].workItem.warnings?.[0]).toContain('no status mapping')
    expect(result.data?.fetchStatus).toBe('complete')
  })

  it('uses the configured workflow state mapping for closed issues', async () => {
    h.syncConfig.mockResolvedValue({
      policy: 'inbound',
      statusMappingEnabled: true,
      statusMappings: { closed: 'done' },
    })
    h.provider.listIssues.mockResolvedValueOnce({
      issues: [issue(1, 'closed')],
      hasMore: false,
    })
    await startGitHubImport('org_1', {
      repositoryId: 'repo_1',
      projectId: 'prj_1',
    })
    const rows = (h.state.job?.bundle as { rows: any[] }).rows
    expect(rows[0].workItem.status).toBe('done')
    expect(rows[0].workItem.warnings ?? []).toEqual([])
  })

  it('rejects a repository that is not connected', async () => {
    h.db.prisma.gitHubRepositoryConnection.findFirst.mockResolvedValue(null)
    const result = await startGitHubImport('org_1', { repositoryId: 'repo_x' })
    expect(result.error?.code).toBe('projects/github-repository-not-connected')
  })
})
