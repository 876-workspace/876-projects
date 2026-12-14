/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const captured = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  savedViews: [] as Array<{
    id: string
    name: string
    filters?: unknown
  }>,
  issuesQuery: undefined as unknown,
  paginationHref: undefined as string | undefined,
  tabsProps: undefined as
    | {
        title?: string
        currentView?: string
        statusValue?: string
        explicitStatus?: string
        currentFilters: unknown
      }
    | undefined,
  railSections: undefined as unknown,
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'project-issues.status': { defaultViewRef: captured.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))
vi.mock('next/navigation', () => ({ notFound: vi.fn() }))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => true }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: vi.fn().mockResolvedValue({}),
  requireProjectsContext: vi
    .fn()
    .mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('@/features/projects/workflow-state-options', () => ({
  loadWorkflowStateOptions: vi.fn().mockResolvedValue({
    states: [],
    scopedStates: [
      { id: 'st_backlog', category: 'backlog' },
      { id: 'st_todo', category: 'unstarted' },
      { id: 'st_started', category: 'started' },
      { id: 'st_done', category: 'completed' },
      { id: 'st_canceled', category: 'canceled' },
    ],
    error: null,
  }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      retrieve: vi.fn().mockResolvedValue({
        data: { id: 'prj_1', name: 'Alpha' },
        error: null,
      }),
    },
    projectTeams: {
      list: vi.fn().mockResolvedValue({
        data: {
          data: [
            { teamId: 'team_1', team: { key: 'ENG', name: 'Engineering' } },
          ],
        },
        error: null,
      }),
    },
    savedViews: {
      list: vi.fn().mockImplementation(async () => ({
        data: { data: captured.savedViews },
        error: null,
      })),
    },
  },
}))
vi.mock('@/features/projects/components/issues-data', () => ({
  IssuesData: (props: { query: unknown; paginationHref?: string }) => {
    captured.issuesQuery = props.query
    captured.paginationHref = props.paginationHref
    return <div>Issues</div>
  },
}))
vi.mock('@/features/projects/saved-views/project-work-tabs', () => ({
  ProjectWorkTabs: (props: {
    title?: string
    currentView?: string
    statusValue?: string
    explicitStatus?: string
    currentFilters: unknown
  }) => {
    captured.tabsProps = props
    return <div>Tabs</div>
  },
}))
vi.mock(
  '@/features/projects/components/issues-grid-controls',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('@/features/projects/components/issues-grid-controls')
      >()
    return {
      ...actual,
      IssuesViewLayout: ({
        savedViewsRail,
        children,
      }: {
        savedViewsRail?: React.ReactNode
        children: React.ReactNode
      }) => (
        <div>
          {savedViewsRail}
          {children}
        </div>
      ),
    }
  }
)
vi.mock('@/features/projects/saved-views/saved-views-rail', () => ({
  SavedViewsRail: (props: { sections: unknown }) => {
    captured.railSections = props.sections
    return <div>Rail</div>
  },
}))
vi.mock('../_components/project-tabs.js', () => ({
  ProjectTabs: () => <div>Project tabs</div>,
}))

import ProjectIssuesPage from './page.js'

afterEach(() => {
  cleanup()
  captured.defaultViewRef = undefined
  captured.savedViews = []
  captured.issuesQuery = undefined
  captured.paginationHref = undefined
  captured.tabsProps = undefined
  captured.railSections = undefined
})

const FINISHED_SAVED_VIEW = {
  id: 'view_done',
  name: 'Finished work',
  filters: {
    v: 1,
    root: {
      kind: 'group',
      op: 'and',
      children: [
        {
          kind: 'condition',
          field: 'status',
          operator: 'is',
          value: 'done',
        },
      ],
    },
  },
}

describe('ProjectIssuesPage', () => {
  it('defaults to Active status when neither view nor status is set, and respects a saved status preference', async () => {
    const view = render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      project: 'prj_1',
      statusIds: ['st_backlog', 'st_todo', 'st_started'],
    })
    expect(captured.tabsProps).toMatchObject({
      title: 'Alpha',
      currentView: 'all',
      statusValue: 'active',
      explicitStatus: undefined,
    })
    expect(captured.paginationHref).toBe('/projects/prj_1/issues')

    captured.defaultViewRef = 'system:started'
    view.rerender(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      statusIds: ['st_started'],
    })
    expect(captured.tabsProps).toMatchObject({
      currentView: 'all',
      statusValue: 'started',
      explicitStatus: undefined,
    })
  })

  it('applies explicit ?status=X, carries it in paging, and drops status from saved views rail links while keeping team and priority', async () => {
    captured.defaultViewRef = 'system:started'
    captured.savedViews = [FINISHED_SAVED_VIEW]

    const view = render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({
          status: 'completed',
          team: 'team_1',
          priority: 'high',
        }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      statusIds: ['st_done'],
      teamId: 'team_1',
      priority: 'high',
    })
    expect(captured.tabsProps).toMatchObject({
      currentView: 'all',
      statusValue: 'completed',
      explicitStatus: 'completed',
    })
    expect(captured.paginationHref).toBe(
      '/projects/prj_1/issues?status=completed&team=team_1&priority=high'
    )
    expect(captured.railSections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          views: expect.arrayContaining([
            expect.objectContaining({
              value: 'all',
              href: '/projects/prj_1/issues?team=team_1&priority=high',
            }),
            expect.objectContaining({
              value: 'mine',
              href: '/projects/prj_1/issues?view=mine&team=team_1&priority=high',
            }),
          ]),
        }),
        expect.objectContaining({
          views: expect.arrayContaining([
            expect.objectContaining({
              value: 'view_done',
              href: '/projects/prj_1/issues?view=view_done&team=team_1&priority=high',
            }),
          ]),
        }),
      ])
    )

    view.rerender(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ status: 'all' }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      statusIds: undefined,
    })
    expect(captured.tabsProps).toMatchObject({
      statusValue: 'all',
      explicitStatus: 'all',
    })
  })

  it('sends no statusIds for ?view=V without status so the view filter decides, even with a preferred status', async () => {
    captured.defaultViewRef = 'system:started'
    captured.savedViews = [FINISHED_SAVED_VIEW]

    render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ view: 'view_done' }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      project: 'prj_1',
      statusIds: undefined,
      filter: FINISHED_SAVED_VIEW.filters,
    })
    expect(captured.tabsProps).toMatchObject({
      currentView: 'view_done',
      explicitStatus: undefined,
    })
    expect(captured.paginationHref).toBe(
      '/projects/prj_1/issues?view=view_done'
    )
  })

  it('sends statusIds and keeps view, status, team, and priority in paging for ?view=V&status=X', async () => {
    captured.savedViews = [FINISHED_SAVED_VIEW]

    render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({
          view: 'view_done',
          status: 'completed',
          team: 'team_1',
          priority: 'high',
        }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      project: 'prj_1',
      statusIds: ['st_done'],
      filter: FINISHED_SAVED_VIEW.filters,
      teamId: 'team_1',
      priority: 'high',
    })
    expect(captured.tabsProps).toMatchObject({
      currentView: 'view_done',
      statusValue: 'completed',
      explicitStatus: 'completed',
    })
    expect(captured.paginationHref).toBe(
      '/projects/prj_1/issues?view=view_done&status=completed&team=team_1&priority=high'
    )
  })

  it('filters by the selected Team without injecting statusIds on ?view=mine and saves it as a valid filter condition', async () => {
    render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ view: 'mine', team: 'team_1' }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      assignee: 'usr_1',
      teamId: 'team_1',
      statusIds: undefined,
    })
    expect(captured.tabsProps?.currentFilters).toEqual({
      v: 1,
      root: {
        kind: 'group',
        op: 'and',
        children: [
          {
            kind: 'condition',
            field: 'assignee',
            operator: 'is',
            value: 'usr_1',
          },
          { kind: 'condition', field: 'team', operator: 'is', value: 'team_1' },
        ],
      },
    })
  })
})
