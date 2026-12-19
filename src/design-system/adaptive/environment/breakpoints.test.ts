import { describe, expect, it } from 'vitest'

import { SIZE_BREAKPOINTS, sizeClassForWidth } from './breakpoints'

describe('sizeClassForWidth', () => {
  it.each([
    [320, 'compact'],
    [767, 'compact'],
    [768, 'medium'],
    [1023, 'medium'],
    [1024, 'expanded'],
    [1440, 'expanded'],
  ] as const)('%i px is %s', (width, size) => {
    expect(sizeClassForWidth(width)).toBe(size)
  })

  it('keeps 768 as the phone boundary', () => {
    expect(SIZE_BREAKPOINTS).toEqual({ medium: 768, expanded: 1024 })
  })
})
