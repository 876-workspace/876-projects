import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'

import { TimeCalendar, TimeCalendarSkeleton } from './time-calendar.js'

function calendarProps() {
  return {
    monthLabel: 'September 2026',
    monthStart: '2026-09-01',
    days: [
      {
        date: '2026-09-14',
        minutes: 150,
        entries: [
          { id: 'te_1', label: 'Acme website', minutes: 150, href: '/time/entries/te_1' },
        ],
      },
    ],
    prevMonthHref: '/time?month=2026-08',
    nextMonthHref: '/time?month=2026-10',
    logTimeBaseHref: '/time/entries/new',
  }
}

describe('TimeCalendar', () => {
  it('renders the month label and total', () => {
    render(<TimeCalendar {...calendarProps()} />)

    expect(screen.getByText('September 2026')).toBeInTheDocument()
    expect(screen.getByText('Month total 2:30')).toBeInTheDocument()
  })

  it('shows per-day totals with compact entries', () => {
    render(<TimeCalendar {...calendarProps()} />)

    expect(screen.getByText('Acme website')).toBeInTheDocument()
    const day = screen.getByRole('gridcell', { name: /2026-09-14/ })
    expect(day).toHaveTextContent('2:30')
  })

  it('navigates months through host hrefs', () => {
    render(<TimeCalendar {...calendarProps()} />)

    expect(screen.getByRole('link', { name: 'Previous month' })).toHaveAttribute(
      'href',
      '/time?month=2026-08'
    )
    expect(screen.getByRole('link', { name: 'Next month' })).toHaveAttribute(
      'href',
      '/time?month=2026-10'
    )
  })

  it('links log-time per day with the date query', () => {
    render(<TimeCalendar {...calendarProps()} />)

    const links = screen.getAllByRole('link', { name: '+ Log time' })
    expect(links.length).toBeGreaterThan(0)
    expect(links[0]).toHaveAttribute('href', '/time/entries/new?date=2026-09-01')
  })

  it('starts weeks on the host weekStartsOn', () => {
    const { container } = render(
      <TimeCalendar {...calendarProps()} weekStartsOn={0} />
    )

    const headers = [...container.querySelectorAll('[role="grid"] > div')]
      .slice(0, 7)
      .map((node) => node.textContent)
    expect(headers).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  })

  it('moves focus with arrow keys', async () => {
    const user = userEvent.setup()
    render(<TimeCalendar {...calendarProps()} />)

    const first = screen.getByRole('gridcell', { name: /2026-09-01/ })
    first.focus()
    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('gridcell', { name: /2026-09-02/ })).toHaveFocus()
  })

  it('moves focus down a week and jumps home', async () => {
    const user = userEvent.setup()
    render(<TimeCalendar {...calendarProps()} />)

    const first = screen.getByRole('gridcell', { name: /2026-09-01/ })
    first.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('gridcell', { name: /2026-09-08/ })).toHaveFocus()

    await user.keyboard('{Home}')
    expect(screen.getByRole('gridcell', { name: /2026-09-01/ })).toHaveFocus()
  })

  it('renders a calendar-shaped skeleton', () => {
    const { container } = render(<TimeCalendarSkeleton />)

    expect(container.querySelectorAll('.grid > *').length).toBeGreaterThanOrEqual(42)
  })
})
