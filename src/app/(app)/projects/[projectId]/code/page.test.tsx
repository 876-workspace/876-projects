import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  mockOverview: {
    object: 'project-code-overview' as const,
    projectId: 'prj_1',
    repositories: [
      {
        repositoryId: 'repo_1',
        name: 'web-frontend',
        fullName: 'org/web-frontend',
        defaultBranch: 'main',
        isPrivate: true,
        enabled: true,
        access: 'active',
      },
    ],
    activePullRequests: [
      {
        object: 'code-pull-request' as const,
        id: 'cpr_1',
        tenantId: 'org_1',
        repositoryId: 'repo_1',
        number: 101,
        url: 'https://github.com/org/web-frontend/pull/101',
        title: 'feat: add overview tabs',
        state: 'open' as const,
        draft: false,
        author: { login: 'developer', bot: false },
        authorLogin: 'developer',
        baseBranch: 'main',
        headBranch: 'feat-overview',
        headSha: '1111111111111111111111111111111111111111',
        mergeCommitSha: null,
        mergeable: true,
        mergeableState: 'clean',
        stats: { additions: 50, deletions: 10, changedFiles: 3 },
        commentCount: 2,
        latestActivityAt: 100,
        reviewState: 'APPROVED' as const,
        reviewers: [],
        checksState: 'PASSING' as const,
        checks: {
          state: 'PASSING' as const,
          total: 5,
          pending: 0,
          failed: 0,
          headSha: '1111111111111111111111111111111111111111',
          unresolved: [],
        },
        previews: [],
        openedAt: 100,
        closedAt: null,
        mergedAt: null,
        lastEventAt: 100,
        lastSyncedAt: 100,
        updatedAt: 100,
        provider: 'github' as const,
        repository: { id: 'repo_1', owner: 'org', name: 'web-frontend' },
        verification: { state: 'passed' as const },
        readiness: {
          state: 'ready' as const,
          blockers: [],
          warnings: [],
        },
        merge: { enabled: true, available: true },
        stale: false,
        syncedAt: 100,
      },
    ],
    recentMerges: [
      {
        object: 'code-pull-request' as const,
        id: 'cpr_0',
        tenantId: 'org_1',
        repositoryId: 'repo_1',
        number: 99,
        url: 'https://github.com/org/web-frontend/pull/99',
        title: 'feat: initial setup',
        state: 'merged' as const,
        draft: false,
        author: { login: 'lead', bot: false },
        authorLogin: 'lead',
        baseBranch: 'main',
        headBranch: 'setup',
        headSha: '0000000000000000000000000000000000000000',
        mergeCommitSha: '2222222222222222222222222222222222222222',
        mergeable: true,
        mergeableState: 'clean',
        stats: { additions: 100, deletions: 0, changedFiles: 5 },
        commentCount: 0,
        latestActivityAt: 50,
        reviewState: 'APPROVED' as const,
        reviewers: [],
        checksState: 'PASSING' as const,
        checks: {
          state: 'PASSING' as const,
          total: 2,
          pending: 0,
          failed: 0,
          headSha: '0000000000000000000000000000000000000000',
          unresolved: [],
        },
        previews: [],
        openedAt: 50,
        closedAt: 60,
        mergedAt: 60,
        lastEventAt: 60,
        lastSyncedAt: 60,
        updatedAt: 60,
        provider: 'github' as const,
        repository: { id: 'repo_1', owner: 'org', name: 'web-frontend' },
        verification: { state: 'passed' as const },
        readiness: {
          state: 'merged' as const,
          blockers: [],
          warnings: [],
        },
        merge: { enabled: false, available: false },
        stale: false,
        syncedAt: 60,
      },
    ],
    failingChecks: [],
    automationScope: [
      {
        id: 'ar_1',
        name: 'Move to In progress on PR open',
        trigger: 'development.pull-request.opened',
        mode: 'shadow',
        priority: 10,
        scope: 'project' as const,
      },
    ],
  },
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    code: {
      getProjectCodeOverview: vi.fn().mockImplementation(() =>
        Promise.resolve({
          data: mocks.mockOverview,
          error: null,
        })
      ),
    },
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/projects/prj_1/code',
}))

vi.mock('../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => <div>Breadcrumb</div>,
}))

const { default: ProjectCodePage } = await import('./page.js')
const { ProjectCodeData } = await import('./_components/project-code-data.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({})
  mocks.context.mockResolvedValue({ orgId: 'org_1', userId: 'user_1' })
})

describe('ProjectCodePage', () => {
  it('renders Project Code tab with repositories, active PRs, recent merges and automation scope', async () => {
    const content = await ProjectCodeData({
      orgId: 'org_1',
      projectId: 'prj_1',
    })
    render(content)

    expect(screen.getByText('org/web-frontend')).toBeInTheDocument()
    expect(screen.getByText('Branch: main')).toBeInTheDocument()
    expect(screen.getAllByText(/active/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/feat: add overview tabs/i)).toBeInTheDocument()
    expect(screen.getByText(/#99 feat: initial setup/i)).toBeInTheDocument()
    expect(
      screen.getByText('Move to In progress on PR open')
    ).toBeInTheDocument()
    expect(screen.getByText(/shadow/i)).toBeInTheDocument()
  })
})
