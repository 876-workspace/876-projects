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

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: pushMock }),
  usePathname: () => '/projects/prj_1/issues',
  useSearchParams: () => new URLSearchParams(),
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

  it('indicates active system view, preserves explicit status, and shows an active filter chip for selected team', () => {
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="blocked"
        statusValue="completed"
        explicitStatus="completed"
        savedViews={[]}
        participatingTeams={[
          { teamId: 'tm_1', key: 'ENG', name: 'Engineering' },
        ]}
        selectedTeamId="tm_1"
        canEdit={false}
      />
    )

    expect(
      screen.getByRole('heading', { name: 'Completed issues' })
    ).toBeVisible()
    expect(screen.getByText('Engineering (ENG)')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove team filter' })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove team filter' }))
    expect(pushMock).toHaveBeenCalledWith(
      '/projects/prj_1/issues?view=blocked&status=completed'
    )
  })

  it('switches to grid view and exposes Hide fields, Filter, Group, and Sort in the single toolbar', async () => {
    window.localStorage.clear()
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
      expect(
        screen.getByRole('button', { name: /^Hide fields/ })
      ).toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: /^Filter/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Group issues' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sort issues' })
    ).toBeInTheDocument()
  })
})
