import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { WorkItemIcon } from './work-item-icon.js'

describe('WorkItemIcon', () => {
  it('renders the type glyph with an accessible label', () => {
    const markup = renderToStaticMarkup(<WorkItemIcon typeKey="bug" />)

    expect(markup).toContain('🐛')
    expect(markup).toContain('role="img"')
    expect(markup).toContain('aria-label="Bug"')
  })

  it('renders the work-kind glyph for classified tasks', () => {
    const markup = renderToStaticMarkup(
      <WorkItemIcon typeKey="task" workKind="security" />
    )

    expect(markup).toContain('🔒')
    expect(markup).toContain('aria-label="Security"')
  })

  it('renders nothing when the item is unclassified', () => {
    expect(renderToStaticMarkup(<WorkItemIcon typeKey="task" />)).toBe('')
    expect(
      renderToStaticMarkup(<WorkItemIcon typeKey="task" workKind={null} />)
    ).toBe('')
  })
})
