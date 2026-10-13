import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  ProjectsSection,
  ProjectsSectionHeader,
} from './projects-section-header'

describe('ProjectsSectionHeader', () => {
  it('renders the title as a section heading', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeader title="My work" />
    )

    expect(markup).toContain('<h2')
    expect(markup).toContain('My work')
    expect(markup).not.toContain('See all')
  })

  it('renders detail text and a See all link when provided', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeader
        title="Live & active work"
        detail="2 live agents · 1 run"
        href="/delivery"
      />
    )

    expect(markup).toContain('2 live agents · 1 run')
    expect(markup).toContain('See all')
    expect(markup).toContain('href="/delivery"')
  })

  it('prefers a custom action over the See all link', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeader
        title="Work"
        href="/issues"
        action={<button type="button">Retry</button>}
      />
    )

    expect(markup).toContain('Retry')
    expect(markup).not.toContain('See all')
  })

  it('forwards an id for labelled sections', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeader id="milestone-issues" title="Issues (4)" />
    )

    expect(markup).toContain('id="milestone-issues"')
  })
})

describe('ProjectsSection', () => {
  it('renders a spacing-only section wrapper', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSection aria-label="Work">
        <p>content</p>
      </ProjectsSection>
    )

    expect(markup).toContain('<section')
    expect(markup).toContain('projects-section')
    expect(markup).toContain('aria-label="Work"')
    expect(markup).toContain('content')
  })
})
