import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ProjectsSectionHeading } from './projects-section-heading'

describe('ProjectsSectionHeading', () => {
  it('renders the title', () => {
    const markup = renderToStaticMarkup(<ProjectsSectionHeading title="Work" />)

    expect(markup).toContain('Work')
    expect(markup).not.toContain('See all')
  })

  it('renders detail text and a See all link when provided', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeading
        title="Work"
        href="/issues?project=prj_1"
        detail="3 of 9 complete"
      />
    )

    expect(markup).toContain('3 of 9 complete')
    expect(markup).toContain('See all')
    expect(markup).toContain('href="/issues?project=prj_1"')
  })

  it('forwards an id for labelled sections', () => {
    const markup = renderToStaticMarkup(
      <ProjectsSectionHeading id="milestone-issues" title="Issues (4)" />
    )

    expect(markup).toContain('id="milestone-issues"')
  })
})
