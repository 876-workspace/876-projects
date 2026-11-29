import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ProjectsTableCard } from './projects-table-card.js'

describe('ProjectsTableCard', () => {
  it('renders a visible title and description', () => {
    const markup = renderToStaticMarkup(
      <ProjectsTableCard title="Backlog" description="3 issues">
        <p>rows</p>
      </ProjectsTableCard>
    )

    expect(markup).toContain('<h2')
    expect(markup).toContain('Backlog')
    expect(markup).toContain('3 issues')
    expect(markup).toContain('rows')
    expect(markup).not.toContain('aria-label')
  })

  it('renders titleless with an accessible label and no header spacing', () => {
    const markup = renderToStaticMarkup(
      <ProjectsTableCard ariaLabel="Projects">
        <p>rows</p>
      </ProjectsTableCard>
    )

    expect(markup).toContain('aria-label="Projects"')
    expect(markup).not.toContain('<h2')
    expect(markup).not.toContain('<header')
    expect(markup).toContain('rows')
  })

  it('renders a description-only header as compact metadata', () => {
    const markup = renderToStaticMarkup(
      <ProjectsTableCard
        ariaLabel="Projects"
        description="12 projects in this view"
      >
        <p>rows</p>
      </ProjectsTableCard>
    )

    expect(markup).toContain('12 projects in this view')
    expect(markup).not.toContain('<h2')
  })

  it('keeps toolbar, filters, and footer regions', () => {
    const markup = renderToStaticMarkup(
      <ProjectsTableCard
        ariaLabel="Projects"
        toolbar={<div>toolbar</div>}
        filters={<div>filters</div>}
        footer={<div>footer</div>}
      >
        <p>rows</p>
      </ProjectsTableCard>
    )

    expect(markup).toContain('toolbar')
    expect(markup).toContain('filters')
    expect(markup).toContain('footer')
  })
})
