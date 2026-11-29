import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'

import { TimesheetStatus } from './timesheet-status.js'

describe('TimesheetStatus', () => {
  it('renders each lifecycle status', () => {
    const { rerender } = render(<TimesheetStatus status="draft" />)
    expect(screen.getByText('draft')).toBeInTheDocument()

    rerender(<TimesheetStatus status="submitted" />)
    expect(screen.getByText('submitted')).toBeInTheDocument()

    rerender(<TimesheetStatus status="approved" />)
    expect(screen.getByText('approved')).toBeInTheDocument()

    rerender(<TimesheetStatus status="rejected" />)
    expect(screen.getByText('rejected')).toBeInTheDocument()
  })

  it('shows a locked indicator without a badge', () => {
    const { container } = render(<TimesheetStatus status="approved" locked />)

    expect(screen.getByText('Locked')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-slot="badge"]')).toHaveLength(1)
  })

  it('hides the locked indicator when unlocked', () => {
    render(<TimesheetStatus status="draft" />)

    expect(screen.queryByText('Locked')).toBeNull()
  })
})
