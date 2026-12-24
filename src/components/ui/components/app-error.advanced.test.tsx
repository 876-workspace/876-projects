import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppError } from './app-error.js'

function error(overrides: Partial<{ code: string; message: string }> = {}) {
  return {
    code: 'crm/team-not-found',
    message: 'Team not found.',
    ...overrides,
  }
}

describe('AppError - non-blocking notice', () => {

  it('hides code by default, shows when showCode true', () => {
    const { rerender } = render(<AppError error={error()} />)
    expect(screen.queryByText('crm/team-not-found')).not.toBeInTheDocument()
    rerender(<AppError error={error()} showCode />)
    expect(screen.getByText('crm/team-not-found')).toBeVisible()
  })

  it('is accessible: message is not an alert that would steal focus', () => {
    render(
      <AppError
        error={error({ message: 'Customer not found.' })}
        title="Load failed"
      />
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toBeVisible()
  })

  it('never renders httpStatus', () => {
    render(<AppError error={error()} showCode />)
    expect(screen.queryByText(/404/)).not.toBeInTheDocument()
    expect(screen.queryByText(/500/)).not.toBeInTheDocument()
  })
})
