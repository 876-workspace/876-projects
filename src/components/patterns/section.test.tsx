import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Section, SectionHeader, SectionHeading } from './section'

describe('Section', () => {
  it('renders a header with a detail and a See all link', () => {
    const markup = renderToStaticMarkup(
      <Section aria-labelledby="work">
        <SectionHeader id="work" title="Work" detail="12 open" href="/issues" />
      </Section>
    )

    expect(markup).toContain('<section')
    expect(markup).toContain('id="work"')
    expect(markup).toContain('12 open')
    expect(markup).toContain('href="/issues"')
    expect(markup).toContain('See all')
  })

  it('renders a group heading without a link by default', () => {
    const markup = renderToStaticMarkup(
      <SectionHeading title="Notifications" />
    )

    expect(markup).toContain('Notifications')
    expect(markup).not.toContain('href=')
  })
})
