import { describe, expect, it } from 'vitest'

import { cn } from '../../../../src/lib/utils.js'

describe('cn', () => {
  it('keeps custom text sizes alongside text colors', () => {
    expect(cn('text-stat tabular-nums', 'text-fg-subtle')).toBe(
      'text-stat tabular-nums text-fg-subtle'
    )
    expect(cn('text-fg text-heading leading-6 font-medium')).toBe(
      'text-fg text-heading leading-6 font-medium'
    )
  })

  it('still merges conflicting default utilities', () => {
    expect(cn('text-sm', 'text-lg')).toBe('text-lg')
    expect(cn('bg-surface', 'bg-card')).toBe('bg-card')
  })
})
