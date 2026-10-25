import '@testing-library/jest-dom/vitest'

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  OrganizationMemberWorkProfile,
  toWorkProfileValue,
  workProfileMode,
  type WorkProfileValue,
} from './work-profile.js'

const departments = [{ value: 'dept_ops', label: 'Operations' }]
const positions = [{ value: 'pos_disp', label: 'Dispatcher' }]
const locations = [{ value: 'loc_kgn', label: 'Kingston HQ' }]
const managers = [{ value: 'mem_mgr', label: 'Alejandra Reyes' }]

function profile(overrides: Partial<WorkProfileValue> = {}): WorkProfileValue {
  return {
    employeeNumber: 'E-1042',
    departmentId: 'dept_ops',
    positionId: 'pos_disp',
    jobTitle: 'Senior Dispatcher',
    managerMembershipId: 'mem_mgr',
    employmentType: 'full-time',
    hireDate: 1735689600,
    locationId: 'loc_kgn',
    workLocationText: null,
    ...overrides,
  }
}

const options = { departments, positions, locations, managers }

describe('OrganizationMemberWorkProfile', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders nothing in hidden mode', () => {
    const { container } = render(
      <OrganizationMemberWorkProfile
        value={profile()}
        mode="hidden"
        {...options}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('shows resolved labels in read-only mode', () => {
    render(
      <OrganizationMemberWorkProfile
        value={profile()}
        mode="read-only"
        {...options}
      />
    )

    expect(screen.getByText('Operations')).toBeInTheDocument()
    expect(screen.getByText('Dispatcher')).toBeInTheDocument()
    expect(screen.getByText('Alejandra Reyes')).toBeInTheDocument()
    expect(screen.getByText('Full-time')).toBeInTheDocument()
    expect(screen.getByText('Kingston HQ')).toBeInTheDocument()
    expect(screen.getByText('Jan 1, 2025')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Save' })
    ).not.toBeInTheDocument()
  })

  it('marks an HR-managed profile and offers no editing', () => {
    render(
      <OrganizationMemberWorkProfile
        value={profile()}
        mode="managed-by-hr"
        onSave={vi.fn()}
        {...options}
      />
    )

    expect(screen.getByText('Managed by 876 HR')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('falls back to the free-text work location when no location is set', () => {
    render(
      <OrganizationMemberWorkProfile
        value={profile({ locationId: null, workLocationText: 'Remote' })}
        mode="read-only"
        {...options}
      />
    )

    expect(screen.getByText('Remote')).toBeInTheDocument()
  })

  it('renders em dashes for an absent profile', () => {
    render(
      <OrganizationMemberWorkProfile
        value={null}
        mode="read-only"
        {...options}
      />
    )

    expect(screen.getAllByText('—')).toHaveLength(8)
  })

  it('saves the edited draft with trimmed text and null for cleared fields', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(null)
    render(
      <OrganizationMemberWorkProfile
        value={profile()}
        mode="editable"
        onSave={onSave}
        {...options}
      />
    )

    await user.clear(screen.getByLabelText('Job title'))
    await user.type(screen.getByLabelText('Job title'), '  Lead  ')
    await user.clear(screen.getByLabelText('Employee number'))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      profile({ jobTitle: 'Lead', employeeNumber: null })
    )
  })

  it('shows a save error beside the form and keeps the draft', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue({
      code: 'employee/managed-by-hr',
      message: 'This work profile is managed by 876 HR.',
    })
    render(
      <OrganizationMemberWorkProfile
        value={profile()}
        mode="editable"
        onSave={onSave}
        {...options}
      />
    )

    await user.clear(screen.getByLabelText('Job title'))
    await user.type(screen.getByLabelText('Job title'), 'Driver')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByText('This work profile is managed by 876 HR.')
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Job title')).toHaveValue('Driver')
  })

  it('converts the hire date input to unix seconds at UTC midnight', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(null)
    render(
      <OrganizationMemberWorkProfile
        value={profile({ hireDate: null })}
        mode="editable"
        onSave={onSave}
        {...options}
      />
    )

    await user.type(screen.getByLabelText('Hire date'), '2024-03-15')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(profile({ hireDate: 1710460800 }))
  })

  it('offers the location description only when no location is picked', () => {
    render(
      <OrganizationMemberWorkProfile
        value={profile({ locationId: null })}
        mode="editable"
        onSave={vi.fn()}
        {...options}
      />
    )

    expect(
      screen.getByLabelText('Work location description')
    ).toBeInTheDocument()
  })
})

describe('toWorkProfileValue', () => {
  it('returns null when the member has no profile', () => {
    expect(toWorkProfileValue(null)).toBeNull()
  })

  it('maps directory fields and uses start_date as the hire date', () => {
    expect(
      toWorkProfileValue({
        employee_number: '00442',
        department_id: 'dept_ops',
        position_id: 'pos_disp',
        job_title: 'Dispatcher',
        manager_membership_id: 'mem_mgr',
        employment_type: 'part-time',
        start_date: 1735689600,
        location_id: null,
        work_location_text: 'Remote',
        managed_by: 'enterprise',
      })
    ).toEqual({
      employeeNumber: '00442',
      departmentId: 'dept_ops',
      positionId: 'pos_disp',
      jobTitle: 'Dispatcher',
      managerMembershipId: 'mem_mgr',
      employmentType: 'part-time',
      hireDate: 1735689600,
      locationId: null,
      workLocationText: 'Remote',
    })
  })
})

describe('workProfileMode', () => {
  it('is managed-by-hr whenever HR owns the profile, even for editors', () => {
    expect(workProfileMode({ managed_by: 'hr' }, true)).toBe('managed-by-hr')
  })

  it('is editable for an editor of an Enterprise-managed profile', () => {
    expect(workProfileMode({ managed_by: 'enterprise' }, true)).toBe('editable')
  })

  it('is read-only for a viewer without edit rights, including no profile', () => {
    expect(workProfileMode(null, false)).toBe('read-only')
  })
})
