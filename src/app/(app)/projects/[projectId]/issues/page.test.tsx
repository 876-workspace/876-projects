/** @vitest-environment jsdom */
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const captured = vi.hoisted(() => ({
  issuesQuery: undefined as unknown,
  currentFilters: undefined as unknown,
}))

vi.mock('next/navigation', () => ({ notFound: vi.fn() }))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => true }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: vi.fn().mockResolvedValue({}),
  requireProjectsContext: vi
    .fn()
    .mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' }),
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
  IssuesData: (props: { query: unknown }) => {
    captured.issuesQuery = props.query
    return <div>Issues</div>
  },
}))
vi.mock('@/features/projects/saved-views/project-work-tabs', () => ({
  ProjectWorkTabs: (props: { currentFilters: unknown }) => {
    captured.currentFilters = props.currentFilters
    return <div>Tabs</div>
  },
}))
vi.mock('../_components/project-tabs.js', () => ({
  ProjectTabs: () => <div>Project tabs</div>,
}))

import ProjectIssuesPage from './page.js'

describe('ProjectIssuesPage', () => {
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
    })
    expect(captured.currentFilters).toEqual({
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
