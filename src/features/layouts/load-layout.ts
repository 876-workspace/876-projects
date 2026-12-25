import 'server-only'

import {
  availableTileKeys,
  defaultLayout,
  meetsRequirement,
  tileRequirement,
  type DashboardLayout,
  type LayoutSurface,
} from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'

export type LoadedLayout = {
  layout: DashboardLayout
  /** Set when the saved layout could not be read; editing is then off. */
  error: string | null
}

/**
 * The viewer's layout of a page. When it cannot be read, the built-in layout is
 * shown, filtered by what the viewer is known to hold.
 */
export async function loadLayout({
  orgId,
  userId,
  surface,
  permissions,
  modules,
}: {
  orgId: string
  userId: string
  surface: LayoutSurface
  permissions: readonly string[]
  /** Enabled modules, for the fallback; the service resolves its own. */
  modules: readonly string[]
}): Promise<LoadedLayout> {
  let message = 'The layout could not be loaded.'
  try {
    const result = await projects.dashboardLayouts.retrieve(orgId, surface, {
      actorUserId: userId,
      actorPermissions: permissions,
    })
    if (!result.error && result.data)
      return { layout: result.data, error: null }
    message = result.error?.message ?? message
  } catch {
    // The built-in layout below stands in.
  }
  const viewer = { permissions, modules }
  return {
    error: message,
    layout: {
      object: 'projects.dashboard-layout',
      surface,
      source: 'default',
      tiles: defaultLayout(surface).filter((tile) => {
        const requirement = tileRequirement(tile.insightKey)
        return requirement !== null && meetsRequirement(requirement, viewer)
      }),
      available: availableTileKeys(surface, viewer),
      canSetOrganizationDefault: false,
    },
  }
}
