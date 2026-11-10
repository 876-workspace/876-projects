import { describe, expect, it } from 'vitest'
import { EDITION_FEATURES } from '@876/projects'
import { runtimeFeaturesLocal } from './local.js'

describe('runtimeFeaturesLocal', () => {
  it('disables all cloud-only capabilities in the community edition', async () => {
    const cloudCapabilityFeatures = EDITION_FEATURES.filter(
      (
        feature
      ): feature is typeof feature & {
        gate: { kind: 'capability'; capability: string }
      } =>
        feature.availability === 'cloud-only' &&
        feature.gate.kind === 'capability'
    )
    expect(cloudCapabilityFeatures.length).toBeGreaterThan(0)

    const capabilities = await runtimeFeaturesLocal.getCapabilities('org')
    for (const feature of cloudCapabilityFeatures) {
      expect(capabilities[feature.gate.capability]).toBe(false)
    }
  })
})
