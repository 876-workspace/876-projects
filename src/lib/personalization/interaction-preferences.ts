import 'server-only'

import { cache } from 'react'
import {
  DEFAULT_INTERACTION_PREFERENCES,
  INTERACTION_PREFERENCES_KEY,
  interactionPreferencesSchema,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

export function toInteractionPreferences(stored: {
  value?: unknown
  revision: number | null
}) {
  const value = interactionPreferencesSchema.safeParse(stored.value)
  return {
    settings: value.success ? value.data : DEFAULT_INTERACTION_PREFERENCES,
    revision: stored.revision ?? 0,
  }
}

export const readInteractionPreferences = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      INTERACTION_PREFERENCES_KEY,
      { userId }
    )
    if (!result.data) return { data: null, error: result.error }
    return { data: toInteractionPreferences(result.data), error: null }
  }
)
