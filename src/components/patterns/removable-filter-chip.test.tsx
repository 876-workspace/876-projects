import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { RemovableFilterChip } from './removable-filter-chip'

describe('RemovableFilterChip', () => {
  it('links the remove control to the cleared URL', () => {
    const markup = renderToStaticMarkup(
      <RemovableFilterChip
        label="Priority: High"
        removeHref="/issues"
        removeLabel="Remove priority filter"
      />
    )

    expect(markup).toContain('Priority: High')
    expect(markup).toContain('href="/issues"')
    expect(markup).toContain('aria-label="Remove priority filter"')
  })
})
