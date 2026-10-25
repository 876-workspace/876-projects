/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StatBlock } from './stat-block.js'

afterEach(cleanup)

describe('StatBlock', () => {
  it('renders the label over a tabular value', () => {
    render(<StatBlock label="Open" value={12} />)

    expect(screen.getByText('Open')).toBeInTheDocument()
    expect(screen.getByText('12')).toHaveClass('tabular-nums')
  })

  it('keeps muted values full-size in the subtle tone', () => {
    render(<StatBlock label="Live" value={0} muted />)

    const value = screen.getByText('0')
    expect(value).toHaveClass('text-fg-subtle')
    expect(value).toHaveClass('text-stat')
  })

  it('renders the compact summary size', () => {
    render(<StatBlock label="Owner" value="Raheem" size="sm" />)

    expect(screen.getByText('Raheem')).toHaveClass('text-heading')
    expect(screen.getByText('Raheem')).not.toHaveClass('text-stat')
  })

  it('links the whole block when href is set', () => {
    render(<StatBlock label="Mine" value={3} href="/issues" />)

    expect(screen.getByRole('link', { name: /Mine\s*3/ })).toHaveAttribute(
      'href',
      '/issues'
    )
  })
})
