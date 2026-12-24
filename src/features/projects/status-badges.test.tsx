import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { IssueStatusBadge } from './status-badges.js'

afterEach(cleanup)

describe('IssueStatusBadge', () => {
  it('hides the status dot by default and when showDot is false', () => {
    const { rerender } = render(<IssueStatusBadge status="in-progress" />)
    const defaultBadge = screen.getByText('In Progress')
    expect(defaultBadge).toHaveClass('ds-status')
    expect(defaultBadge).toHaveAttribute('data-tone', 'warning')
    expect(defaultBadge).toHaveAttribute('data-variant', 'pill')
    expect(defaultBadge).toHaveAttribute('data-dot', 'false')

    rerender(
      <IssueStatusBadge
        status="done"
        showDot={false}
        dotColor="var(--console-violet)"
      />
    )
    const hiddenDotBadge = screen.getByText('Done')
    expect(hiddenDotBadge).toHaveAttribute('data-dot', 'false')
    expect(hiddenDotBadge.style.getPropertyValue('--tone')).toBe('')
  })

  it('shows the status dot when showDot is true and applies custom dotColor', () => {
    const { rerender } = render(<IssueStatusBadge status="in-review" showDot />)
    const badge = screen.getByText('In Review')
    expect(badge).toHaveClass('ds-status')
    expect(badge).toHaveAttribute('data-tone', 'info')
    expect(badge).not.toHaveAttribute('data-dot', 'false')

    rerender(
      <IssueStatusBadge
        status="todo"
        showDot
        dotColor="var(--console-violet)"
      />
    )
    const customDotBadge = screen.getByText('Todo')
    expect(customDotBadge).toHaveAttribute('data-variant', 'outline')
    expect(customDotBadge).not.toHaveAttribute('data-dot', 'false')
    expect(customDotBadge.style.getPropertyValue('--tone')).toBe(
      'var(--console-violet)'
    )
  })
})
