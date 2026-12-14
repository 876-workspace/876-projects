/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Project } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import type { GoalFilterStatus } from '../goal-filters.js'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/goals',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { GoalFilterBar } = await import('./goal-filter-bar.js')

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    object: 'projects.project',
    id: 'prj_1',
    tenantId: 'tnt_1',
    name: 'Alpha Redesign',
    key: 'ALP',
    slug: 'alpha-redesign',
    description: null,
    leadUserId: null,
    leadMembershipId: null,
    visibility: 'organization',
    priority: 'none',
    startDatePrecision: 'day',
    targetDatePrecision: 'day',
    revision: 0,
    status: 'active',
    health: 'on-track',
    startDate: null,
    targetDate: null,
    nextIssueNumber: 1,
    customerId: null,
    defaultWorkItemTypeId: null,
    position: 0,
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
    memberCount: 1,
    updateCadence: 'off',
    updateStale: false,
    nextUpdateDue: null,
    customFields: [],
    ...overrides,
  }
}

function renderBar({
  project = '',
  status = 'active',
}: {
  project?: string
  status?: GoalFilterStatus
} = {}) {
  return render(
    <GoalFilterBar
      projects={[makeProject()]}
      project={project}
      status={status}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('GoalFilterBar', () => {
  it('shows the single Filter button, ViewHeading views, and no Apply button', () => {
    renderBar({ project: 'prj_1', status: 'active' })

    expect(
      screen.getByRole('button', { name: /Filter.*1/ })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Goals: Active' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    expect(screen.getByLabelText('Project')).toHaveValue('prj_1')
    expect(screen.queryByLabelText('Status')).toBeNull()
  })

  it('navigates when the project filter changes inside the Filter menu', () => {
    renderBar()

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'prj_1' },
    })

    expect(mocks.push).toHaveBeenCalledWith('/goals?project=prj_1')
  })

  it('links all status views and preserves the project filter', () => {
    mocks.search = 'project=prj_1&cursor=p1'
    renderBar({ project: 'prj_1', status: 'active' })

    fireEvent.click(screen.getByRole('button', { name: 'Change goals view' }))
    for (const [label, value] of [
      ['Completed', 'completed'],
      ['Active', 'active'],
      ['Canceled', 'canceled'],
      ['All statuses', 'all'],
    ]) {
      expect(screen.getByRole('menuitem', { name: label })).toHaveAttribute(
        'href',
        `/goals?project=prj_1&status=${value}`
      )
    }
  })

  it('clears the Goal filters and all page state without changing the active view', () => {
    mocks.search = 'status=completed&project=prj_1&page=2&after=next&sort=target&scope=a&scope=b'
    renderBar({ project: 'prj_1', status: 'completed' })

    expect(screen.getByRole('link', { name: 'Clear all' })).toHaveAttribute(
      'href',
      '/goals?status=completed&sort=target&scope=a&scope=b'
    )
    expect(screen.getByRole('link', { name: 'Remove project filter' })).toHaveAttribute(
      'href',
      '/goals?status=completed&sort=target&scope=a&scope=b'
    )
  })

  it('renders an active chip and Clear all only while a filter is applied', () => {
    const { unmount } = renderBar()
    expect(screen.queryByRole('link', { name: 'Clear all' })).toBeNull()
    unmount()

    renderBar({ project: 'prj_1' })
    expect(screen.getByText('Alpha Redesign')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Clear all' })).toHaveAttribute(
      'href',
      '/goals'
    )
  })
})
