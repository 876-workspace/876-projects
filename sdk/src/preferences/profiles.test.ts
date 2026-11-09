import { describe, expect, it } from 'vitest'
import { findPreferenceDefinition } from './definitions.js'
import { findPreferenceProfile, PREFERENCE_PROFILES } from './profiles.js'

describe('PREFERENCE_PROFILES', () => {
  it('profile keys are unique', () => {
    const keys = PREFERENCE_PROFILES.map((p) => p.key)
    const unique = new Set(keys)
    expect(unique.size).toBe(keys.length)
  })

  it('every profile value parses with its definition schema', () => {
    for (const profile of PREFERENCE_PROFILES) {
      for (const [key, value] of Object.entries(profile.values)) {
        const def = findPreferenceDefinition(key)
        expect(
          def,
          `preference definition not found for key ${key}`
        ).toBeDefined()
        const parsed = def!.schema.safeParse(value)
        expect(
          parsed.success,
          `value for ${key} in profile ${profile.key} failed validation: ${
            parsed.success ? '' : parsed.error.message
          }`
        ).toBe(true)
      }
    }
  })

  it('findPreferenceProfile finds by key and returns undefined for unknown', () => {
    expect(findPreferenceProfile('standard')?.key).toBe('standard')
    expect(findPreferenceProfile('detailed-engineering')?.key).toBe(
      'detailed-engineering'
    )
    expect(findPreferenceProfile('minimal-reporting')?.key).toBe(
      'minimal-reporting'
    )
    expect(findPreferenceProfile('unknown-profile')).toBeUndefined()
  })
})
