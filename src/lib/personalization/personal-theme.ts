import 'server-only'

import { cache } from 'react'
import {
  DEFAULT_PERSONAL_THEME,
  PERSONAL_THEME_KEY,
  personalThemeSchema,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

export const readPersonalTheme = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      PERSONAL_THEME_KEY,
      { userId }
    )
    if (!result.data) return { data: null, error: result.error }
    const parsed = personalThemeSchema.safeParse(result.data.value)
    return {
      data: {
        value: parsed.success ? parsed.data : DEFAULT_PERSONAL_THEME,
        revision: result.data.revision ?? 0,
      },
      error: null,
    }
  }
)
