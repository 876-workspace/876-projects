/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DocsSearchForm, DocsShell } from './docs-shell.js'

describe('DocsShell mobile behavior', () => {
  it('collapses navigation into a disclosure on narrow viewports', () => {
    render(
      <DocsShell nav={<nav aria-label="Docs pages" />} toc={<div>On this page</div>}>
        <article>Content</article>
      </DocsShell>
    )
    // Narrow-viewport disclosure toggle.
    expect(screen.getByText('Pages')).toBeInTheDocument()
    // Both nav mount points exist; CSS shows one per breakpoint.
    expect(screen.getAllByLabelText('Docs pages')).toHaveLength(2)
  })

  it('reserves the bottom safe area for narrow-viewport chrome', () => {
    const { container } = render(
      <DocsShell nav={<nav aria-label="Docs pages" />}>
        <article>Content</article>
      </DocsShell>
    )
    expect(container.firstElementChild?.className).toContain(
      'pb-[calc(env(safe-area-inset-bottom)+4rem)]'
    )
  })

  it('renders a full-width search form that caps on wider screens', () => {
    render(<DocsSearchForm base="/projects/p/docs" query="" />)
    expect(screen.getByRole('search').className).toContain('w-full')
    expect(screen.getByRole('search').className).toContain('sm:max-w-72')
    expect(screen.getByLabelText('Search Docs')).toHaveAttribute(
      'placeholder',
      'Search Docs'
    )
  })
})
