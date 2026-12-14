import type { z } from 'zod'
import type { AgentFeatures } from '../agent-configuration.js'
import type { PreferenceScopeType } from '../types/preferences.js'

export type PreferenceGroup =
  | 'planning'
  | 'writing'
  | 'delegation'
  | 'usage'
  | 'live-view'
  | 'docs'
  | 'releases'
  | 'guidance'
  | 'appearance'
  | 'navigation'
  | 'module-setup'

export const PREFERENCE_GROUP_LABELS: Record<PreferenceGroup, string> = {
  planning: 'Planning',
  writing: 'Writing',
  delegation: 'Delegation',
  usage: 'Usage',
  'live-view': 'Live view',
  docs: 'Documentation',
  releases: 'Releases',
  guidance: 'Shared rules',
  appearance: 'Appearance',
  navigation: 'Navigation',
  'module-setup': 'Module setup',
}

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
  /** Included in projects_context preferences and the settings line. */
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
