import type { z } from 'zod'
import type { PreferenceScopeType } from '../types/preferences.js'

export interface PreferenceDefinition<S extends z.ZodType = z.ZodType> {
  key: string
  description: string
  /** Scopes that may store a value for this preference. */
  scopes: readonly PreferenceScopeType[]
  schema: S
  default: z.infer<S>
}

export function definePreference<S extends z.ZodType>(
  definition: PreferenceDefinition<S>
): PreferenceDefinition<S> {
  return definition
}

/** The catalog ships empty: no real preferences are implemented yet. */
export const preferenceDefinitions: readonly PreferenceDefinition[] = []

export function findPreferenceDefinition(
  key: string,
  definitions: readonly PreferenceDefinition[] = preferenceDefinitions
): PreferenceDefinition | undefined {
  return definitions.find((definition) => definition.key === key)
}
