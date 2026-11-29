/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StatusPill, statusTone } from './status-pill'

afterEach(cleanup)

describe('statusTone', () => {
  it('maps positive, info, warning, and negative statuses case-insensitively', () => {
    expect(statusTone('active')).toBe('positive')
    expect(statusTone('SUCCEEDED')).toBe('positive')
    expect(statusTone('in-progress')).toBe('info')
    expect(statusTone('at-risk')).toBe('warning')
    expect(statusTone('failed')).toBe('negative')
    expect(statusTone('archived')).toBeUndefined()
  })
})

describe('StatusPill', () => {
  it('formats snake_case and hyphenated statuses as words and allows label overrides', () => {
    const { rerender } = render(<StatusPill status="past_due" />)
    expect(screen.getByText('past due')).toBeInTheDocument()

    rerender(<StatusPill status="off-track" />)
    expect(screen.getByText('off track')).toBeInTheDocument()

    rerender(<StatusPill status="failed" label="Smoke failed" />)
    expect(screen.getByText('Smoke failed')).toBeInTheDocument()
  })

  it('hides positive statuses on phones only when hideNormalOnPhone is set', () => {
    const { container, rerender } = render(
      <StatusPill status="active" hideNormalOnPhone />
    )
    expect(container.firstElementChild).toHaveClass('max-sm:hidden')

    rerender(<StatusPill status="failed" hideNormalOnPhone />)
    expect(container.firstElementChild).not.toHaveClass('max-sm:hidden')

    rerender(<StatusPill status="active" />)
    expect(container.firstElementChild).not.toHaveClass('max-sm:hidden')
  })
})
