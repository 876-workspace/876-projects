import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'

import { CategoryIcon, isCategoryIconKey } from './category-icons.js'

describe('isCategoryIconKey', () => {

  it.each([
    ['an unknown key', 'ladybird'],
    ['an empty string', ''],
    ['a prototype property name', 'toString'],
    ['a non-string', 42],
    ['null', null],
    ['undefined', undefined],
  ])('rejects %s', (_label, value) => {
    expect(isCategoryIconKey(value)).toBe(false)
  })
})

describe('CategoryIcon', () => {

  it.each([
    ['an unknown key', 'ladybird'],
    ['null', null],
    ['undefined', undefined],
  ])('falls back to the tag glyph for %s rather than throwing', (_l, value) => {
    // A category row may hold a key written by an older build. Rendering the
    // fallback is what keeps one retired glyph from taking the settings page
    // down with it.
    const fallback = render(<CategoryIcon name="tag" />)
    const expected = fallback.container.innerHTML

    const { container } = render(
      <CategoryIcon name={value as string | null | undefined} />
    )
    expect(container.innerHTML).toBe(expected)
  })
})
