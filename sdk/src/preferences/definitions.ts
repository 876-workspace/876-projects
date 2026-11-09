import type { z } from 'zod'
import type { AgentFeatures } from '../agent-configuration.js'
import type { PreferenceScopeType } from '../types/preferences.js'
import { PREFERENCE_CATALOG } from './catalog.js'

export type PreferenceGroup =
  'planning' | 'writing' | 'delegation' | 'usage' | 'live-view'

export interface PreferenceDefinition<S extends z.ZodType = z.ZodType> {
  key: string
  /** Help text for the settings UI. */
  description: string
  /** Scopes that may store a value for this preference. */
  scopes: readonly PreferenceScopeType[]
  schema: S
  default: z.infer<S>
  group: PreferenceGroup
  /** Label in the settings UI. */
  label: string
  /** True when the server enforces the value; false when it is advisory. */
  enforced: boolean
  /** Included in guidance_resolve preferences and the settings line. */
  agentVisible: boolean
  /** Label in the agent settings line; required when agentVisible. */
  agentLabel?: string
  /** Value text in the agent settings line; required when agentVisible. */
  display?(value: z.infer<S>): string
  /** The MCP drops this item from the settings line when the feature is off. */
  requiresFeature?: keyof AgentFeatures
}

export function definePreference<S extends z.ZodType>(
  definition: PreferenceDefinition<S>
): PreferenceDefinition<S> {
  return definition
}

/** The typed preference catalog (plan §9.2). */
export const preferenceDefinitions: readonly PreferenceDefinition[] =
  PREFERENCE_CATALOG

export function findPreferenceDefinition(
  key: string,
  definitions: readonly PreferenceDefinition[] = preferenceDefinitions
): PreferenceDefinition | undefined {
  return definitions.find((definition) => definition.key === key)
}
