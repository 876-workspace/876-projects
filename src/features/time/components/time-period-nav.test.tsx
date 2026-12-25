import { base64UrlDecode } from '@876/projects/views'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TimePeriodNav } from './time-period-nav.js'
import { defaultTimePeriod } from './time-period.js'

const WEEK = defaultTimePeriod(1704283200)
const CURRENT_WEEK = { from: 1705276800, to: 1705881599 }

/** The week and the dates a link shows the time of. */
const weekOf = (name: string) => {
  const url = new URL(
    screen.getByRole('link', { name }).getAttribute('href')!,
    'https://p.test'
  )
  const filter = JSON.parse(
    base64UrlDecode(url.searchParams.get('filter')!)!
  ) as { conditions: { value: unknown }[] }
  return {
    from: Number(url.searchParams.get('from')),
    to: Number(url.searchParams.get('to')),
    dates: filter.conditions[0]!.value,
  }
}

describe('TimePeriodNav', () => {
  it('steps the period and shows the range it covers', () => {
    render(<TimePeriodNav period={WEEK} current={WEEK} />)

    expect(screen.getByText('Jan 1 – Jan 7')).toBeInTheDocument()
    expect(weekOf('Previous')).toEqual({
      from: WEEK.from - 604800,
      to: WEEK.to - 604800,
      dates: ['2023-12-25', '2023-12-31'],
    })
    expect(weekOf('Next')).toEqual({
      from: WEEK.from + 604800,
      to: WEEK.to + 604800,
      dates: ['2024-01-08', '2024-01-14'],
    })
  })

  it('offers a way back to the current week only when away from it', () => {
    const { rerender } = render(
      <TimePeriodNav period={WEEK} current={CURRENT_WEEK} />
    )

    expect(weekOf('This week')).toMatchObject(CURRENT_WEEK)

    rerender(<TimePeriodNav period={WEEK} current={WEEK} />)

    expect(screen.queryByRole('link', { name: 'This week' })).toBeNull()
  })
})
