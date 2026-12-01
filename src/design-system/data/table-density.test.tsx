import { describe, expect, it } from 'vitest'

import {
  COMPACT_VIEW_REF,
  densityFromPreference,
  densityResource,
} from './table-density'

describe('table-density', () => {
  it('names the density preference resource for a list', () => {
    expect(densityResource('issues')).toBe('issues.density')
    expect(densityResource('users')).toBe('users.density')
  })

  it('returns compact only when defaultViewRef is the compact ref', () => {
    expect(
      densityFromPreference({
        defaultViewRef: COMPACT_VIEW_REF,
        favoriteViewRefs: [],
      })
    ).toBe('compact')

    expect(
      densityFromPreference({
        defaultViewRef: null,
        favoriteViewRefs: [],
      })
    ).toBe('comfortable')

    expect(
      densityFromPreference({
        defaultViewRef: 'system:comfortable',
        favoriteViewRefs: [],
      })
    ).toBe('comfortable')

    expect(densityFromPreference(undefined)).toBe('comfortable')
  })
})
