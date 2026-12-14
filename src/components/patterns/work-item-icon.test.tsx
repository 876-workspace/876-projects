import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { WorkItemIcon } from './work-item-icon.js'

describe('WorkItemIcon', () => {
  it('renders the type glyph with an accessible label', () => {
    const markup = renderToStaticMarkup(<WorkItemIcon typeKey="bug" />)

    expect(markup).toContain('data-work-item-icon="bug"')
    expect(markup).toContain('viewBox="0 0 16 16"')
    expect(markup).toContain('stroke="currentColor"')
    expect(markup).toContain('role="img"')
    expect(markup).toContain('aria-label="Bug"')
  })

  it('renders the work-kind glyph for classified tasks', () => {
    const markup = renderToStaticMarkup(
      <WorkItemIcon typeKey="task" workKind="security" />
    )

    expect(markup).toContain('data-work-item-icon="security"')
    expect(markup).toContain('aria-label="Security"')
  })

  it('shows every built-in type, with an accessible name for custom types', () => {
    for (const key of ['task', 'subtask', 'bug', 'feature']) {
      expect(renderToStaticMarkup(<WorkItemIcon typeKey={key} />)).toContain(`data-work-item-icon="${key}"`)
    }
    expect(renderToStaticMarkup(<WorkItemIcon typeKey="support" typeName="Support case" />))
      .toContain('aria-label="Support case"')
    expect(renderToStaticMarkup(<WorkItemIcon typeKey="task" decorative />))
      .toContain('aria-hidden="true"')
    expect(renderToStaticMarkup(<WorkItemIcon />)).toBe('')
  })
})
