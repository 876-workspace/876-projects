import {
  PREFERENCE_CATALOG,
  type PreferenceDefinition,
} from '@876/projects/preferences'
import { apiExtensions } from './manifest.js'

/** Community catalog plus extension definitions; a clashing key is a build error. */
export function allPreferenceDefinitions(
  extra: readonly PreferenceDefinition[] = apiExtensions.preferenceDefinitions
): readonly PreferenceDefinition[] {
  const keys = new Set(PREFERENCE_CATALOG.map((d) => d.key))
  for (const definition of extra) {
    if (keys.has(definition.key))
      throw new Error(
        `Extension preference ${definition.key} redefines an existing key.`
      )
    keys.add(definition.key)
  }
  return [...PREFERENCE_CATALOG, ...extra]
}

export const preferenceDefinitionsWithExtensions = allPreferenceDefinitions()
