import { describe, expect, it } from 'vitest'

import { sizeClassForWidth } from './breakpoints'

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
})
