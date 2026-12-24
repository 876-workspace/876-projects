import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { ApprovalList } from './approval-list.js'

const ROWS = [
  {
    workerId: 'w-1',
    workerName: 'Ada',
    minutes: 480,
    status: 'submitted' as const,
    detailHref: '/approvals/w-1',
  },
  {
    workerId: 'w-2',
    workerName: 'Grace',
    minutes: 120,
    status: 'approved' as const,
    detailHref: '/approvals/w-2',
  },
]

function listProps() {
  return {
    rows: ROWS,
    periodLabel: 'Week of Sep 14',
    prevPeriodHref: '/approvals?week=prev',
    nextPeriodHref: '/approvals?week=next',
    statusFilter: 'all' as const,
    onStatusFilterChange: vi.fn(),
    searchQuery: '',
    onSearchChange: vi.fn(),
  }
}

describe('ApprovalList', () => {
  it('renders worker rows with hours, status, and detail links', () => {
    render(<ApprovalList {...listProps()} />)

    expect(screen.getByRole('link', { name: 'Ada' })).toHaveAttribute(
      'href',
      '/approvals/w-1'
    )
    expect(screen.getByText('8:00')).toBeInTheDocument()
    expect(screen.getByText('submitted')).toBeInTheDocument()
  })

  it('filters rows by the search query', () => {
    render(<ApprovalList {...listProps()} searchQuery="grace" />)

    expect(screen.queryByText('Ada')).toBeNull()
    expect(screen.getByText('Grace')).toBeInTheDocument()
  })
})
