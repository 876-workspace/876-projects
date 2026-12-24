/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DashboardTileUnavailable } from './dashboard-tile'

describe('tile states', () => {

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
