import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CapacityTable } from './capacity-table.js'
import type { CapacityRow } from '@/types/reporting'

function row(overrides: Partial<CapacityRow> = {}): CapacityRow {
  return {
    id: 'cap_1',
    member: 'Ada',
    minutesPerWeek: 2250,
    effectiveFrom: 1788220800,
    effectiveTo: null,
    ...overrides,
  }
}

describe('CapacityTable', () => {
  it('renders a week of capacity as hours', () => {
    render(<CapacityTable rows={[row()]} />)

    expect(screen.getByText('37.5h')).toBeInTheDocument()
  })

  it('lists an open-ended week without an end date', () => {
    render(<CapacityTable rows={[row()]} />)

    expect(screen.getByText('Sep 1, 2026')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('links each row to its editor', () => {
    render(<CapacityTable rows={[row()]} />)

    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/settings/capacity/cap_1/edit'
    )
  })

  it('renders a short empty state', () => {
    render(<CapacityTable rows={[]} />)

    expect(screen.getByText('No capacity recorded')).toBeInTheDocument()
  })

  it('confines the table to an independent horizontal scroll region', () => {
    render(<CapacityTable rows={[row()]} />)

    // The table card content region owns horizontal scrolling (overflow-x
    // via .projects-table-card-content), so the table must render inside it.
    expect(
      screen
        .getByRole('table')
        .closest('.projects-table-card-content')
    ).toBeInTheDocument()
  })
})
