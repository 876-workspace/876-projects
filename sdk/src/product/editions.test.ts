import { describe, expect, it } from 'vitest'
import { runtimeCapabilitiesSchema } from '../delivery-capabilities.js'
import { EDITION_FEATURES } from './editions.js'

describe('EDITION_FEATURES', () => {
  it('ensures every capability gate names a key of runtimeCapabilitiesSchema.shape', () => {
    const capabilityKeys = Object.keys(runtimeCapabilitiesSchema.shape)
    for (const feature of EDITION_FEATURES) {
      if (feature.gate.kind === 'capability') {
        expect(capabilityKeys).toContain(feature.gate.capability)
      }
    }
  })

  it('ensures every cloud-only feature has a gate other than none, except entries with a note', () => {
    for (const feature of EDITION_FEATURES) {
      if (feature.availability === 'cloud-only') {
        if (feature.gate.kind === 'none') {
          expect(feature.gate.note).toBeDefined()
        } else {
          expect(feature.gate.kind).not.toBe('none')
        }
      }
    }
  })

  it('ensures key values are unique', () => {
    const keys = EDITION_FEATURES.map((f) => f.key)
    const uniqueKeys = new Set(keys)
    expect(uniqueKeys.size).toBe(keys.length)
  })
})
