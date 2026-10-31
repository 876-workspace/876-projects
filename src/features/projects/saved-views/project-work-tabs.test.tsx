/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectWorkTabs } from './project-work-tabs.js'
import type { SavedView } from '@876/projects/contracts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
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
  afterEach(cleanup)

  it('renders default system views and custom saved views', () => {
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

    expect(screen.getByText('All')).toBeInTheDocument()
    expect(screen.getByText('My work')).toBeInTheDocument()
    expect(screen.getByText('Blocked')).toBeInTheDocument()
    expect(screen.getByText('Agent active')).toBeInTheDocument()
    expect(screen.getByText('Needs verification')).toBeInTheDocument()
    expect(screen.getByText('Backend Bugs')).toBeInTheDocument()
    expect(screen.getByText('Engineering')).toBeInTheDocument()
  })

  it('indicates active system view', () => {
    render(
      <ProjectWorkTabs
        projectId="prj_1"
        currentView="blocked"
        savedViews={[]}
        participatingTeams={[]}
        canEdit={false}
      />
    )

    const blockedTab = screen.getByText('Blocked').closest('a')
    expect(blockedTab).toHaveAttribute('aria-current', 'page')
  })
})
