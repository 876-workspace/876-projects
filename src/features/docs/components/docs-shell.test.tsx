/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DocsReaderHeader } from './docs-reader-header.js'

afterEach(cleanup)

describe('DocsShell mobile behavior', () => {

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
