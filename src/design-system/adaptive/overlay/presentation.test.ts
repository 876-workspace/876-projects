import { describe, expect, it } from 'vitest'

import { resolvePresentation } from './presentation'

describe('resolvePresentation', () => {

  it('lets an override change one size class only', () => {
    const override = { expanded: 'sheet' } as const
    expect(resolvePresentation('inspector', 'expanded', override)).toBe('sheet')
    expect(resolvePresentation('inspector', 'compact', override)).toBe('sheet')
    expect(resolvePresentation('picker', 'medium', override)).toBe('popover')
  })
})
