import 'server-only'

import { cache } from 'react'
import {
  CALENDAR_PREFERENCES_KEY,
  calendarPreferencesSchema,
  DEFAULT_CALENDAR_PREFERENCES,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

export const readCalendarPreferences = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      CALENDAR_PREFERENCES_KEY,
      { userId }
    )
    if (!result.data) return { data: null, error: result.error }
    const value = calendarPreferencesSchema.safeParse(result.data.value)
    return {
      data: {
        settings: value.success ? value.data : DEFAULT_CALENDAR_PREFERENCES,
        revision: result.data.revision ?? 0,
      },
      error: null,
    }
  }
)
