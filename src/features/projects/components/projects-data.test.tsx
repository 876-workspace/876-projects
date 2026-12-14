import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listPortfolio: vi.fn(),
  savedViewsList: vi.fn(),
  requireContext: vi.fn(),
  requireAccess: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.requireContext,
  requireAppAccess: mocks.requireAccess,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    savedViews: { list: mocks.savedViewsList },
    projects: { portfolio: mocks.listPortfolio },
  },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {}, error: null }),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/projects',
}))

import { ProjectsData } from './projects-data.js'

const ALPHA_ITEM = {
  project: {
    object: 'projects.project' as const,
    id: 'project_1',
    tenantId: 'org_1',
    name: 'Alpha',
    key: 'ALP',
    slug: 'alpha',
    description: 'First project',
    leadUserId: null,
    leadMembershipId: null,
    priority: 'none',
    startDate: null,
    targetDate: null,
    startDatePrecision: 'day',
    targetDatePrecision: 'day',
    revision: 0,
    nextIssueNumber: 1,
    status: 'active',
    health: 'on-track',
    customerId: null,
    defaultWorkItemTypeId: null,
    position: 0,
    archivedAt: null,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    customFields: [],
  },
  teams: [],
  memberUserIds: [],
  progress: {
    object: 'projects.project-progress',
    schemaVersion: 1,
    projectId: 'project_1',
    generatedAt: 1700000000,
    work: {
      completed: 0,
      started: 0,
      notStarted: 0,
      canceled: 0,
      count: 0,
      estimate: 0,
      completedEstimate: 0,
    },
    runs: { active: 0, completed: 0, failed: 0, total: 0 },
    verification: { verified: 0, pending: 0, failed: 0, total: 0 },
    documentation: { current: 0, pending: 0, total: 0 },
  },
  blockedIssueCount: 0,
  lastUpdateAt: null,
}

describe('ProjectsData', () => {
  beforeEach(() => {
    mocks.listPortfolio.mockReset()
    mocks.savedViewsList.mockReset()
    mocks.requireContext.mockResolvedValue({ orgId: 'org_1' })
    mocks.requireAccess.mockResolvedValue({
      orgId: 'org_1',
      permissions: ['projects.view', 'projects.edit'],
    })
    mocks.savedViewsList.mockResolvedValue({
      data: { data: [] },
      error: null,
    })
  })

  it('queries portfolio projects through the Projects API with applied filters', async () => {
    mocks.listPortfolio.mockResolvedValue({
      data: {
        items: [ALPHA_ITEM],
        availableTeams: [],
        availableCustomers: [],
        appliedFilters: { status: ['active'] },
      },
      error: null,
    })

    const markup = renderToStaticMarkup(
      await ProjectsData({
        status: 'active',
        queryParams: { blocked: 'true', activeRun: 'true' },
      })
    )

    expect(mocks.listPortfolio).toHaveBeenCalledWith('org_1', {
      filters: {
        v: 1,
        status: ['planned', 'active'],
        blocked: true,
        activeRun: true,
      },
    })
    expect(markup).toContain('Alpha')
  })

  it.each(['paused', 'completed', 'canceled', 'all'] as const)(
    'queries the server portfolio for %s before rendering records',
    async (status) => {
      mocks.listPortfolio.mockResolvedValue({
        data: {
          items: [],
          availableTeams: [],
          availableCustomers: [],
          appliedFilters: { v: 1 },
        },
        error: null,
      })
      await ProjectsData({ status, queryParams: { status, q: 'Alpha' } })
      expect(mocks.listPortfolio).toHaveBeenCalledWith('org_1', {
        filters: { v: 1, status: [status], q: 'Alpha' },
      })
    }
  )

  it('restores a personal saved default and freezes it for the next page', async () => {
    mocks.savedViewsList.mockResolvedValue({
      data: { data: [{ id: 'view_1', name: 'Blocked', filters: { v: 1, blocked: true } }] },
      error: null,
    })
    mocks.listPortfolio.mockResolvedValue({
      data: {
        items: [], availableTeams: [], availableCustomers: [],
        appliedFilters: { v: 1, blocked: true }, truncated: true, nextCursor: '250',
      },
      error: null,
    })

    const result = renderToStaticMarkup(await ProjectsData({
      preference: { defaultViewRef: 'saved:view_1', favoriteViewRefs: [] },
    }))
    expect(mocks.listPortfolio).toHaveBeenCalledWith('org_1', {
      filters: { v: 1, blocked: true },
    })
    expect(result).toContain('view=view_1')
    expect(result).toContain('cursor=250')
  })

  it('does not query a broader collection for an unavailable explicit view', async () => {
    const result = renderToStaticMarkup(await ProjectsData({ queryParams: { view: 'missing' } }))
    expect(result).toContain('This saved view is unavailable')
    expect(mocks.listPortfolio).not.toHaveBeenCalled()
  })

  it('says when more Projects match and links to the next set', async () => {
    mocks.listPortfolio.mockResolvedValue({
      data: {
        items: [ALPHA_ITEM],
        availableTeams: [],
        availableCustomers: [],
        appliedFilters: { status: ['active'] },
        truncated: true,
        nextCursor: '250',
      },
      error: null,
    })
    const markup = renderToStaticMarkup(
      await ProjectsData({
        status: 'active',
        queryParams: { activeRun: 'true' },
      })
    )
    expect(markup).toContain('More Projects match')
    expect(markup).toContain('cursor=250')
    expect(markup).toContain('activeRun=true')
  })

  it('keeps a failed portfolio query visible as an error notice', async () => {
    mocks.listPortfolio.mockResolvedValue({
      data: null,
      error: { code: 'network/offline', message: 'Database query failed' },
    })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(markup).toContain('Some project data could not be loaded')
    expect(markup).toContain('Database query failed')
  })

  it('renders a quiet empty state with a creation action when no projects exist', async () => {
    mocks.listPortfolio.mockResolvedValue({
      data: {
        items: [],
        availableTeams: [],
        availableCustomers: [],
        appliedFilters: {},
      },
      error: null,
    })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(markup).toContain('No projects yet')
    expect(markup).toContain('href="/projects/new"')
  })

  it('shows leadless and non-member projects to an organization admin without an implicit membership filter', async () => {
    mocks.requireContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_org_admin',
      role: 'admin',
    })
    mocks.requireAccess.mockResolvedValue({
      orgId: 'org_1',
      permissions: ['projects.view', 'projects.create', 'projects.edit'],
    })
    const otherOwnerItem = {
      ...ALPHA_ITEM,
      project: {
        ...ALPHA_ITEM.project,
        id: 'project_2',
        name: 'Other Team Project',
        key: 'OTP',
        slug: 'other-team-project',
        leadUserId: 'usr_someone_else',
        leadMembershipId: 'mem_someone_else',
      },
      memberUserIds: ['usr_someone_else'],
    }
    mocks.listPortfolio.mockResolvedValue({
      data: {
        items: [ALPHA_ITEM, otherOwnerItem],
        availableTeams: [],
        availableCustomers: [],
        appliedFilters: { v: 1, status: ['all'] },
      },
      error: null,
    })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(mocks.listPortfolio).toHaveBeenCalledWith('org_1', {
      filters: { v: 1, status: ['all'] },
    })
    expect(markup).toContain('Alpha')
    expect(markup).toContain('Other Team Project')
  })
})
