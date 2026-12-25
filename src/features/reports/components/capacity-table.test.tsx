import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { CapacityTable } from './capacity-table.js'
import type { CapacityRow } from '@/types/reporting'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}))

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
})
