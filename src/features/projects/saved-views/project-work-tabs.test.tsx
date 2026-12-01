/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectWorkTabs } from './project-work-tabs.js'
import type { SavedView } from '@876/projects/contracts'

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

  it('renders default system views, saved views, and team filter in the Filter menu', () => {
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

    expect(screen.getAllByText('All').length).toBeGreaterThan(0)
    expect(screen.getByText('My work')).toBeInTheDocument()
    expect(screen.getByText('Blocked')).toBeInTheDocument()
    expect(screen.getByText('Agent active')).toBeInTheDocument()
    expect(screen.getByText('Needs verification')).toBeInTheDocument()
    expect(screen.getByText('Backend Bugs')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Team'), {
      target: { value: 'tm_1' },
    })
    expect(pushMock).toHaveBeenCalledWith('/projects/prj_1/issues?team=tm_1')
  })

  it('indicates active system view and shows an active filter chip for selected team', () => {
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="blocked"
        savedViews={[]}
        participatingTeams={[
          { teamId: 'tm_1', key: 'ENG', name: 'Engineering' },
        ]}
        selectedTeamId="tm_1"
        canEdit={false}
      />
    )

    const blockedLink = screen.getByRole('link', { name: 'Blocked' })
    expect(blockedLink).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('Engineering (ENG)')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove team filter' })
    ).toBeInTheDocument()
  })
})
