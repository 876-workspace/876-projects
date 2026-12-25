import type { ViewDefinition } from '@876/projects/views'
import {
  CALENDAR_PREFERENCES_KEY,
  calendarPreferencesSchema,
} from '@876/projects/preferences'

import { prisma } from '../../db/index.js'
import type { SavedViewReader } from '../../platform/views/resolve-list-query.js'
import { canSeeListView, type ListViewer } from './list-views.access.js'
import { findView } from './list-views.repository.js'

/** Reads a saved view under the caller's own identity and access. */
export function savedViewReader(
  tenantId: string,
  viewer: ListViewer
): SavedViewReader {
  return async (viewId) => {
    const row = await findView(tenantId, viewId)
    if (!row || !canSeeListView(row, viewer)) return null
    return {
      resourceKey: row.resourceKey,
      definition: row.definition as ViewDefinition,
    }
  }
}

/** The caller's time zone, so relative dates mean their days. */
export async function viewerTimeZone(
  organizationId: string,
  userId: string | null
): Promise<string> {
  if (!userId) return 'UTC'
  const row = await prisma.preferenceValue.findFirst({
    where: {
      organizationId,
      key: CALENDAR_PREFERENCES_KEY,
      scopeType: 'user',
      scopeId: userId,
    },
    select: { value: true },
  })
  const parsed = calendarPreferencesSchema.safeParse(row?.value)
  return parsed.success ? parsed.data.timeZone : 'UTC'
}
