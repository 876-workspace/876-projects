/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DocsReaderHeader } from './docs-reader-header.js'
import { DocsSearchForm, DocsShell } from './docs-shell.js'

afterEach(cleanup)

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

  it('gives DocsReaderHeader search its own full-width row below 640 px without squeezing controls (D6)', () => {
    const { container } = render(
      <DocsReaderHeader
        base="/projects/p/docs"
        projectName="Docs Browser Check"
        product={null}
        current={{ key: 'api-reference', label: 'API reference' }}
        sets={[
          {
            key: 'api-reference',
            label: 'API reference',
            href: '/projects/p/docs/sets/api-reference',
          },
          {
            key: 'guides',
            label: 'Guides',
            href: '/projects/p/docs/sets/guides',
          },
        ]}
        canMaintain
      />
    )
    const header = container.querySelector('[data-docs-reader-header]')!
    expect(header.className).toContain('flex-col')
    expect(header.className).toContain('sm:flex-row')

    const searchForm = screen.getByRole('search')
    expect(searchForm.className).toContain('w-full')
    expect(searchForm.className).toContain('basis-full')
    expect(searchForm.className).toContain('sm:basis-auto')
    expect(searchForm.className).toContain('sm:max-w-72')

    const controls = searchForm.parentElement!
    expect(controls.className).toContain('w-full')
    expect(controls.className).toContain('sm:w-auto')
    expect(controls.className).not.toContain('flex-1')

    expect(screen.getByRole('link', { name: 'Maintain' })).toBeInTheDocument()
  })
})
