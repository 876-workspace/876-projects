/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectWorkTabs } from './project-work-tabs.js'
import type { SavedView } from '@876/projects/contracts'
import { ListViewPreferenceProvider } from '@/design-system/data/list-view-switcher'
import { IssuesGridControlsProvider } from '@/features/projects/components/issues-grid-controls'

const pushMock = vi.fn()
const navMock = vi.hoisted(() => ({ search: '' }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: pushMock }),
  usePathname: () => '/projects/prj_1/issues',
  useSearchParams: () => new URLSearchParams(navMock.search),
}))

const MOCK_VIEW: SavedView = {
  object: 'projects.saved-view',
  id: 'view_1',
  tenantId: 'tnt_1',
  subjectType: 'issue',
  scopeType: 'project',
  scopeId: 'prj_1',
  name: 'Backend Bugs',
  description: null,
  filters: { version: 1, root: { op: 'and', children: [] } },
  display: { layout: 'list' },
  position: 0,
  visibility: 'shared',
  ownerUserId: 'usr_1',
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

describe('ProjectWorkTabs', () => {
  afterEach(() => {
    cleanup()
    pushMock.mockReset()
    navMock.search = ''
    vi.unstubAllGlobals()
  })

  it('renders status views, default system views, saved views, and team filter in the Filter menu', () => {
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="all"
        savedViews={[MOCK_VIEW]}
        participatingTeams={[
          { teamId: 'tm_1', key: 'ENG', name: 'Engineering' },
        ]}
        canEdit={true}
      />
    )

    expect(screen.getByRole('heading', { name: 'Active issues' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change issues view' }))
    expect(
      screen.getByRole('menuitem', { name: 'Active issues' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'All issues' })
    ).toHaveAttribute('href', '/projects/prj_1/issues?status=all')
    expect(
      screen.getByRole('menuitem', { name: 'My work' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Blocked' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Agent active' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Needs verification' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Backend Bugs' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Team'), {
      target: { value: 'tm_1' },
    })
    expect(pushMock).toHaveBeenCalledWith('/projects/prj_1/issues?team=tm_1')
  })

  it('shows the selected view in the heading when ?view=V has no status, and drops view and cursor when choosing a status', () => {
    navMock.search = 'view=view_1&cursor=cur_9&team=tm_1&priority=high'
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="view_1"
        statusValue="started"
        savedViews={[MOCK_VIEW]}
        participatingTeams={[
          { teamId: 'tm_1', key: 'ENG', name: 'Engineering' },
        ]}
        selectedTeamId="tm_1"
        selectedPriority="high"
        canEdit={false}
      />
    )

    expect(
      screen.getByRole('heading', { name: 'Issues: Backend Bugs' })
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change issues view' }))
    expect(
      screen.getByRole('menuitem', { name: 'Active issues' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?status=active&team=tm_1&priority=high'
    )
    expect(
      screen.getByRole('menuitem', { name: 'Completed issues' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?status=completed&team=tm_1&priority=high'
    )
    expect(
      screen.getByRole('menuitem', { name: 'All issues' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?status=all&team=tm_1&priority=high'
    )
  })

  it('drops status from view links in the heading while keeping team and priority, and preserves view and status on filter changes', () => {
    navMock.search = 'view=blocked&status=completed&team=tm_1&priority=high'
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="blocked"
        statusValue="completed"
        explicitStatus="completed"
        savedViews={[MOCK_VIEW]}
        participatingTeams={[
          { teamId: 'tm_1', key: 'ENG', name: 'Engineering' },
        ]}
        selectedTeamId="tm_1"
        selectedPriority="high"
        canEdit={false}
      />
    )

    expect(
      screen.getByRole('heading', { name: 'Completed issues' })
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change issues view' }))
    expect(screen.getByRole('menuitem', { name: 'My work' })).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?view=mine&team=tm_1&priority=high'
    )
    expect(
      screen.getByRole('menuitem', { name: 'Backend Bugs' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?view=view_1&team=tm_1&priority=high'
    )

    expect(screen.getByText('Engineering (ENG)')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove team filter' })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove team filter' }))
    expect(pushMock).toHaveBeenCalledWith(
      '/projects/prj_1/issues?view=blocked&status=completed&priority=high'
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove priority filter' })
    )
    expect(pushMock).toHaveBeenCalledWith(
      '/projects/prj_1/issues?view=blocked&status=completed&team=tm_1'
    )
  })

  it('switches to grid view and exposes Hide fields, Filter, Group, and Sort in the single toolbar', async () => {
    window.localStorage.clear()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: { defaultViewRef: 'system:grid', favoriteViewRefs: [] },
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    render(
      <ListViewPreferenceProvider
        resource="project-issues.layout"
        options={['list', 'grid']}
        defaultView="list"
      >
        <IssuesGridControlsProvider>
          <ProjectWorkTabs
            projectId="prj_1"
            currentView="all"
            savedViews={[MOCK_VIEW]}
            participatingTeams={[]}
            canEdit={true}
          />
        </IssuesGridControlsProvider>
      </ListViewPreferenceProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/view-preferences/project-issues.layout',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            operation: 'set-default',
            viewRef: 'system:grid',
          }),
        })
      )
    )
    expect(
      screen.getByRole('button', { name: /^Hide fields/ })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /^Filter/ })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Group issues' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sort issues' })
    ).toBeInTheDocument()
  })
})
