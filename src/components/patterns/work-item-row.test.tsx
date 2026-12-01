import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { WorkItemRow } from './work-item-row.js'

describe('WorkItemRow', () => {
  it('renders the icon in a leading rail ahead of the content column', () => {
    const markup = renderToStaticMarkup(
      <WorkItemRow
        icon={
          <span role="img" aria-label="Bug">
            🐛
          </span>
        }
        title="Fix the login redirect"
        metadata="PROJ-1 · In Progress · High"
      />
    )

    expect(markup).toContain('grid-cols-[auto_minmax(0,1fr)]')
    expect(markup).toContain('🐛')
    expect(markup.indexOf('🐛')).toBeLessThan(
      markup.indexOf('Fix the login redirect')
    )
    expect(markup.indexOf('Fix the login redirect')).toBeLessThan(
      markup.indexOf('PROJ-1')
    )
  })

  it('keeps the empty rail for iconless rows', () => {
    const withIcon = renderToStaticMarkup(
      <WorkItemRow icon="🐛" title="Titled" metadata="Meta" />
    )
    const withoutIcon = renderToStaticMarkup(
      <WorkItemRow title="Titled" metadata="Meta" />
    )

    expect(withoutIcon).toContain('grid-cols-[auto_minmax(0,1fr)]')
    expect(withoutIcon.match(/w-5/g)?.length).toBe(
      withIcon.match(/w-5/g)?.length
    )
    expect(withoutIcon).not.toContain('role="img"')
  })

  it('supports SVG-backed icons in the rail', () => {
    const markup = renderToStaticMarkup(
      <WorkItemRow
        icon={
          <svg data-testid="kind-icon" aria-hidden="true">
            <circle r="4" />
          </svg>
        }
        title="Titled"
      />
    )

    expect(markup).toContain('data-testid="kind-icon"')
  })

  it('omits the metadata line when absent', () => {
    const markup = renderToStaticMarkup(
      <WorkItemRow icon="🐛" title="Titled" />
    )

    expect(markup).not.toContain('mt-0.5')
  })

  it('applies caller title and metadata styling', () => {
    const markup = renderToStaticMarkup(
      <WorkItemRow
        title="A very long title that should clip"
        titleClassName="truncate"
        metadata="PROJ-1 · In Progress · High"
        metadataClassName="truncate"
      />
    )

    expect(markup.match(/truncate/g)?.length).toBe(2)
  })
})
