/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  DashboardTile,
  DashboardTileEmpty,
  DashboardTileSkeleton,
  DashboardTileUnavailable,
} from './dashboard-tile'

describe('DashboardTile', () => {
  it('renders title, period, action, body and footer', () => {
    render(
      <DashboardTile
        title="Sales"
        period="Last 30 days"
        action={<a href="/x">8 to review</a>}
        footer={<a href="/r">View report</a>}
      >
        body
      </DashboardTile>
    )
    expect(screen.getByRole('region', { name: 'Sales' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Sales' })
    ).toBeInTheDocument()
    expect(screen.getByText('Last 30 days')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: '8 to review' })
    ).toBeInTheDocument()
    expect(screen.getByText('body')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View report' })
    ).toBeInTheDocument()
  })
})

describe('tile states', () => {
  it('skeleton is busy', () => {
    const { container } = render(<DashboardTileSkeleton title="Sales" />)
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true')
  })

  it('empty has a default message', () => {
    render(<DashboardTileEmpty />)
    expect(screen.getByText('Nothing in this period.')).toBeInTheDocument()
  })

  it('unavailable shows a message, a status role and no digit', () => {
    render(<DashboardTileUnavailable retry={<button>Try again</button>} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent("This couldn't be loaded.")
    expect(
      screen.getByRole('button', { name: 'Try again' })
    ).toBeInTheDocument()
    expect(status.textContent).not.toMatch(/\d/)
  })
})
