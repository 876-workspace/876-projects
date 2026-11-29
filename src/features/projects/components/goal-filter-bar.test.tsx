/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Project } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GoalFilterBar } from './goal-filter-bar.js'
import type { GoalFilterStatus } from '../goal-filters.js'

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

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('GoalFilterBar', () => {
  it('shows the current filters and no Apply button', () => {
    renderBar({ project: 'prj_1', status: 'active' })

    expect(screen.getByLabelText('Project')).toHaveValue('prj_1')
    expect(screen.getByRole('link', { name: 'Active' })).toHaveAttribute(
      'aria-current',
      'true'
    )
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
  })

  it('submits the form when the project filter changes', () => {
    const requestSubmit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit')
    renderBar()

    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'prj_1' },
    })

    expect(requestSubmit).toHaveBeenCalledTimes(1)
    expect(requestSubmit.mock.instances[0]).toBe(document.querySelector('form'))
  })

  it('links status segments that preserve the project filter', () => {
    renderBar({ project: 'prj_1', status: 'active' })

    expect(screen.getByRole('link', { name: 'Completed' })).toHaveAttribute(
      'href',
      '/goals?project=prj_1&status=completed'
    )
    expect(screen.getByRole('link', { name: 'Active' })).toHaveAttribute(
      'href',
      '/goals?project=prj_1'
    )
  })

  it('submits the changed controls to the goals route', () => {
    renderBar({ project: 'prj_1' })

    expect(document.querySelector('form')).toHaveAttribute('action', '/goals')
    expect(
      screen.getByLabelText('Project').querySelector('option[value="prj_1"]')
    ).toHaveTextContent('Alpha Redesign')
  })

  it('offers Reset only while a filter is applied', () => {
    const { unmount } = renderBar()
    expect(screen.queryByRole('link', { name: 'Reset' })).toBeNull()
    unmount()

    renderBar({ project: 'prj_1' })
    expect(screen.getByRole('link', { name: 'Reset' })).toHaveAttribute(
      'href',
      '/goals'
    )
  })
})
