import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
          { id: 'te_1', label: 'Acme website', minutes: 150, href: '/time/entries/te_1' },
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

  it('lists per-day grouped entries', () => {
    render(<WorkerTimesheet {...sheetProps()} />)

    expect(screen.getByRole('link', { name: 'Acme website' })).toHaveAttribute(
      'href',
      '/time/entries/te_1'
    )
    expect(screen.getByText('No entries.')).toBeInTheDocument()
  })

  it('shows the rejection reason banner', () => {
    render(<WorkerTimesheet {...sheetProps()} rejectionReason="Missing Friday" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Rejected: Missing Friday')
  })

  it('links log-time and weekly entry destinations', () => {
    render(<WorkerTimesheet {...sheetProps()} />)

    expect(screen.getByRole('link', { name: 'Log time' })).toHaveAttribute(
      'href',
      '/my-time/new'
    )
    expect(screen.getByRole('link', { name: 'Weekly entry' })).toHaveAttribute(
      'href',
      '/my-time/weekly'
    )
  })

  it('submits through the host callback', async () => {
    const user = userEvent.setup()
    const props = sheetProps()
    render(<WorkerTimesheet {...props} />)

    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(props.onSubmit).toHaveBeenCalledTimes(1)
  })

  it('disables submit when the host forbids it', () => {
    render(<WorkerTimesheet {...sheetProps()} canSubmit={false} />)

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  })
})
