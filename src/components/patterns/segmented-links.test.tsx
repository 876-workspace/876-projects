import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SegmentedLinks } from './segmented-links'

describe('SegmentedLinks', () => {
  it('marks the selected option and links every option', () => {
    const markup = renderToStaticMarkup(
      <SegmentedLinks
        ariaLabel="View"
        value="week"
        options={[
          { value: 'week', label: 'Week', href: '/calendar?view=week' },
          { value: 'month', label: 'Month', href: '/calendar?view=month' },
        ]}
      />
    )

    expect(markup).toContain('aria-label="View"')
    expect(markup).toContain('href="/calendar?view=month"')
    expect(markup.match(/aria-current="true"/g)).toHaveLength(1)
    expect(markup).toMatch(/aria-current="true"[^>]*>Week/)
  })
})
