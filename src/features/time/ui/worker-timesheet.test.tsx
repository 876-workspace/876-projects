import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { WorkerTimesheet } from './worker-timesheet.js'

function sheetProps() {
  return {
    weekLabel: 'Week of Sep 14',
    prevWeekHref: '/my-time?week=prev',
    nextWeekHref: '/my-time?week=next',
    totalMinutes: 150,
    days: [
      {
        date: '2026-09-14',
        minutes: 150,
        entries: [
          {
            id: 'te_1',
            label: 'Acme website',
            minutes: 150,
            href: '/time/entries/te_1',
          },
        ],
      },
      { date: '2026-09-15', minutes: 0, entries: [] },
    ],
    rejectionReason: null,
    logTimeHref: '/my-time/new',
    weeklyEntryHref: '/my-time/weekly',
    onSubmit: vi.fn(),
  }
}

describe('WorkerTimesheet', () => {
  it('renders the week switcher with totals', () => {
    render(<WorkerTimesheet {...sheetProps()} />)

    expect(screen.getByText('Week of Sep 14')).toBeInTheDocument()
    expect(screen.getByText('Week total 2:30')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Previous week' })).toHaveAttribute(
      'href',
      '/my-time?week=prev'
    )
  })

  it('disables submit when the host forbids it', () => {
    render(<WorkerTimesheet {...sheetProps()} canSubmit={false} />)

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  })
})
