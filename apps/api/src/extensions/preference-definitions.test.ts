import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { PREFERENCE_CATALOG, definePreference } from '@876/projects/preferences'
import {
  allPreferenceDefinitions,
  preferenceDefinitionsWithExtensions,
} from './preference-definitions.js'

describe('allPreferenceDefinitions', () => {
  it('equals the catalog when empty extra is provided', () => {
    expect(allPreferenceDefinitions([])).toEqual(PREFERENCE_CATALOG)
  })

  it('appends a new key when provided in extra', () => {
    const extraDef = definePreference({
      key: 'extension.custom_key',
      description: 'Custom extension setting',
      scopes: ['organization'],
      schema: z.string(),
      default: 'default-val',
      group: 'planning',
      label: 'Custom Setting',
      enforced: false,
      agentVisible: false,
    })
    const result = allPreferenceDefinitions([extraDef])
    expect(result).toHaveLength(PREFERENCE_CATALOG.length + 1)
    expect(result[result.length - 1]).toEqual(extraDef)
    expect(result.slice(0, PREFERENCE_CATALOG.length)).toEqual(
      PREFERENCE_CATALOG
    )
  })

  it('throws exact message on key clash with existing catalog', () => {
    const clashingKey = PREFERENCE_CATALOG[0].key
    const clashingDef = definePreference({
      key: clashingKey,
      description: 'Clashing setting',
      scopes: ['organization'],
      schema: z.string(),
      default: 'clash',
      group: 'planning',
      label: 'Clash',
      enforced: false,
      agentVisible: false,
    })
    expect(() => allPreferenceDefinitions([clashingDef])).toThrow(
      `Extension preference ${clashingKey} redefines an existing key.`
    )
  })

  it('throws exact message on duplicate keys within extra', () => {
    const extraDef1 = definePreference({
      key: 'extension.dup_key',
      description: 'First dup',
      scopes: ['organization'],
      schema: z.string(),
      default: 'first',
      group: 'planning',
      label: 'First Dup',
      enforced: false,
      agentVisible: false,
    })
    const extraDef2 = definePreference({
      key: 'extension.dup_key',
      description: 'Second dup',
      scopes: ['organization'],
      schema: z.string(),
      default: 'second',
      group: 'planning',
      label: 'Second Dup',
      enforced: false,
      agentVisible: false,
    })
    expect(() => allPreferenceDefinitions([extraDef1, extraDef2])).toThrow(
      'Extension preference extension.dup_key redefines an existing key.'
    )
  })

  it('preferenceDefinitionsWithExtensions equals catalog in Community', () => {
    expect(preferenceDefinitionsWithExtensions).toEqual(PREFERENCE_CATALOG)
  })
})
