import { describe, expect, it } from 'vitest'

import { featurePrefixForAppSlug } from './platform-apps.js'

describe('platform app identities', () => {

  it('derives a stable prefix for a newly registered app', () => {
    expect(featurePrefixForAppSlug('876-market-place')).toBe('market_place')
  })
})
