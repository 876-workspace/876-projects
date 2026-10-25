import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { REPORT_LINKS } from '@/types/reporting'

import { ReportLinks } from './report-links.js'

const PERIOD = { from: 1788220800, to: 1790812800 }

describe('ReportLinks', () => {
  it('links each other report with the period preserved', () => {
    render(<ReportLinks current="work" period={PERIOD} />)

    expect(screen.getByRole('link', { name: 'Time' })).toHaveAttribute(
      'href',
      '/reports/time?from=1788220800&to=1790812800'
    )
    expect(
      screen.getByRole('link', { name: 'Budget variance' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Workload' })).toBeInTheDocument()
  })

  it('renders the report being read as current text rather than a link', () => {
    render(<ReportLinks current="work" period={PERIOD} />)

    expect(screen.queryByRole('link', { name: 'Work' })).toBeNull()
    expect(screen.getByText('Work')).toHaveAttribute('aria-current', 'page')
  })

  it('offers every report on the dashboard, where none is current', () => {
    render(<ReportLinks current={null} period={PERIOD} />)

    // REPORT_LINKS plus the hardcoded delivery library link.
    expect(screen.getAllByRole('link')).toHaveLength(REPORT_LINKS.length + 1)
  })
})

it('preserves project scope when entering report history', () => {
  render(
    <ReportLinks current="ai-delivery" period={PERIOD} projectId="prj_1" />
  )
  expect(
    screen.getByRole('link', { name: 'Delivery report library' })
  ).toHaveAttribute('href', '/reports/delivery?projectId=prj_1')
})
