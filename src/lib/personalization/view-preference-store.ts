import 'server-only'

import { cache } from 'react'
import {
  VIEW_PREFERENCES_KEY,
  viewPreferenceMapSchema,
} from '@876/projects/preferences'
import { projects } from '@/lib/clients/projects'

/** Request-scoped only. Always read the current organization and user's row. */
export const readPersonalViews = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      VIEW_PREFERENCES_KEY,
      { userId }
    )
    if (result.error || !result.data) return { error: result.error, data: null }
    const parsed = viewPreferenceMapSchema.safeParse(result.data.value)
    return parsed.success
      ? {
          data: { views: parsed.data, revision: result.data.revision ?? 0 },
          error: null,
        }
      : { error: null, data: null }
  }
)
