import 'server-only'

import { cache } from 'react'
import {
  DEFAULT_PERSONAL_THEME,
  PERSONAL_THEME_KEY,
  personalThemeSchema,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

export function toPersonalTheme(stored: {
  value?: unknown
  revision: number | null
}) {
  const parsed = personalThemeSchema.safeParse(stored.value)
  return {
    value: parsed.success ? parsed.data : DEFAULT_PERSONAL_THEME,
    revision: stored.revision ?? 0,
  }
}

export const readPersonalTheme = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      PERSONAL_THEME_KEY,
      { userId }
    )
    if (!result.data) return { data: null, error: result.error }
    return { data: toPersonalTheme(result.data), error: null }
  }
)
