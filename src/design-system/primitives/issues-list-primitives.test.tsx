import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ProjectsFilterChip } from './projects-filter-chip.js'
import { ProjectsInput } from './projects-input.js'
import { ProjectsNotice } from '../surfaces/projects-notice.js'

describe('Issues list primitives', () => {
  it('renders a compact search input with an icon slot', () => {
    const markup = renderToStaticMarkup(
      <ProjectsInput
        aria-label="Search issues"
        placeholder="Title or identifier"
        icon={<svg data-testid="search-icon" />}
      />
    )

    expect(markup).toContain('aria-label="Search issues"')
    expect(markup).toContain('data-testid="search-icon"')
    expect(markup).toContain('h-control')
  })

  it('renders a removable filter chip linking to the cleared URL', () => {
    const markup = renderToStaticMarkup(
      <ProjectsFilterChip
        label="Priority: High"
        removeHref="/issues"
        removeLabel="Remove priority filter"
      />
    )

    expect(markup).toContain('Priority: High')
    expect(markup).toContain('href="/issues"')
    expect(markup).toContain('aria-label="Remove priority filter"')
  })

  it('renders an error notice with alert semantics', () => {
    const markup = renderToStaticMarkup(
      <ProjectsNotice
        title="Some issue data could not be loaded"
        description="The filter options failed."
      />
    )

    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Some issue data could not be loaded')
    expect(markup).toContain('The filter options failed.')
  })

  it('renders a status notice for non-error tones', () => {
    const markup = renderToStaticMarkup(
      <ProjectsNotice title="Heads up" tone="info" />
    )

    expect(markup).toContain('role="status"')
  })
})
