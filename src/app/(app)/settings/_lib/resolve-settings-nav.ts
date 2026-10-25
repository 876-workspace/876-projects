import type { AccessContext } from '@876/projects/shared/core/access/index'

import { canAccess, canAccessModule } from '@/lib/auth/access-context'

import { SETTINGS_GROUPS, type SettingsNavGroup } from './settings-nav.js'

/**
 * Filters settings navigation to the sections the subject may open.
 * Resolved on the server from the request-scoped access context; the client
 * nav and the settings index render the filtered groups and never filter
 * client-side. Groups left empty are dropped so no bare label renders.
 */
export function resolveSettingsNav(context: AccessContext): SettingsNavGroup[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        (!item.requires?.module ||
          canAccessModule(context, item.requires.module)) &&
        (!item.requires?.permission ||
          canAccess(context, item.requires.permission))
    ),
  })).filter((group) => group.items.length > 0)
}
