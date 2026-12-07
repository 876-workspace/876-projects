/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const captured = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  issuesQuery: undefined as unknown,
  paginationHref: undefined as string | undefined,
  tabsProps: undefined as
    | {
        title?: string
        statusValue?: string
        explicitStatus?: string
        currentFilters: unknown
      }
    | undefined,
  railSections: undefined as unknown,
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => ({
      value: JSON.stringify({
        defaultViewRef: captured.defaultViewRef ?? null,
        favoriteViewRefs: [],
      }),
    }),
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
      list: vi.fn().mockResolvedValue({ data: { data: [] }, error: null }),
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
  captured.issuesQuery = undefined
  captured.paginationHref = undefined
  captured.tabsProps = undefined
  captured.railSections = undefined
})

describe('ProjectIssuesPage', () => {
  it('defaults to Active status and does not request Done or Canceled states', async () => {
    render(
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
      statusValue: 'active',
      explicitStatus: undefined,
    })
    expect(captured.paginationHref).toBe('/projects/prj_1/issues')
  })

  it('lets an explicit status in the URL override both default and saved preference and carries it in paging and links', async () => {
    captured.defaultViewRef = 'system:started'
    const view = render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      statusIds: ['st_started'],
    })
    expect(captured.tabsProps?.statusValue).toBe('started')

    view.rerender(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ status: 'completed', team: 'team_1' }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      statusIds: ['st_done'],
      teamId: 'team_1',
    })
    expect(captured.tabsProps).toMatchObject({
      statusValue: 'completed',
      explicitStatus: 'completed',
    })
    expect(captured.paginationHref).toBe(
      '/projects/prj_1/issues?status=completed&team=team_1'
    )
    expect(captured.railSections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          views: expect.arrayContaining([
            expect.objectContaining({
              value: 'mine',
              href: '/projects/prj_1/issues?view=mine&status=completed&team=team_1',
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
    expect(captured.tabsProps?.statusValue).toBe('all')
  })

  it('filters by the selected Team and saves it as a valid filter condition', async () => {
    render(
      await ProjectIssuesPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ view: 'mine', team: 'team_1' }),
      })
    )
    expect(captured.issuesQuery).toMatchObject({
      assignee: 'usr_1',
      teamId: 'team_1',
      statusIds: ['st_backlog', 'st_todo', 'st_started'],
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
