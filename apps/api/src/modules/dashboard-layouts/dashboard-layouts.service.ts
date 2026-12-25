import {
  availableTileKeys,
  defaultLayout,
  insightSpec,
  layoutSection,
  layoutTileProblem,
  LAYOUT_TILE_LIMIT,
  MODULE_WIDGET_KEY,
  meetsRequirement,
  SURFACE_REQUIREMENTS,
  tileRequirement,
  type DashboardLayout,
  type LayoutSurface,
  type LayoutTile,
  type SaveDashboardLayout,
} from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { hasModuleAccess, listModules } from '../custom-modules/index.js'
import * as preferences from '../preferences/index.js'
import { layoutKey, readStoredTiles } from './dashboard-layouts.store.js'

export type LayoutActor = {
  userId: string | null
  /** An actor without a permission list holds none. */
  permissions: readonly string[]
  modules: readonly string[]
}

type Person = LayoutActor & { userId: string }

const forbidden = (description: string) => ({
  data: null,
  error: getError('projects/forbidden', { description }),
})

function person(surface: LayoutSurface, actor: LayoutActor): Person | null {
  return actor.userId && meetsRequirement(SURFACE_REQUIREMENTS[surface], actor)
    ? { ...actor, userId: actor.userId }
    : null
}

async function stored(
  organizationId: string,
  surface: LayoutSurface,
  userId: string
) {
  const rows = await preferences.listStored(
    organizationId,
    layoutKey(surface),
    { excludeUserIdsOtherThan: userId }
  )
  const find = (scopeType: string, scopeId: string) => {
    const row = rows.find(
      (entry) => entry.scopeType === scopeType && entry.scopeId === scopeId
    )
    return row ? readStoredTiles(row.value) : null
  }
  const personal = find('user', userId)
  const organization = find('organization', organizationId)
  return {
    personal,
    organization,
    effective: personal ?? organization ?? defaultLayout(surface),
    source: personal
      ? ('personal' as const)
      : organization
        ? ('organization' as const)
        : ('default' as const),
  }
}

/**
 * Answers, for each tile, whether this person may have it now. A module widget
 * also needs its module to exist and to be open to one of the person's roles.
 */
async function tileCheck(
  organizationId: string,
  surface: LayoutSurface,
  actor: LayoutActor,
  tiles: readonly LayoutTile[]
): Promise<(tile: LayoutTile) => boolean> {
  const widgetModules = new Set<string>()
  if (tiles.some((tile) => tile.insightKey === MODULE_WIDGET_KEY)) {
    const listed = await listModules(organizationId)
    for (const entry of listed.data ?? [])
      if (hasModuleAccess(entry.restrictedToRoleKeys, [...actor.permissions]))
        widgetModules.add(entry.id)
  }
  return (tile) => {
    const requirement = tileRequirement(tile.insightKey)
    return (
      requirement !== null &&
      meetsRequirement(requirement, actor) &&
      layoutTileProblem(surface, tile) === null &&
      (!tile.widget || widgetModules.has(tile.widget.moduleId))
    )
  }
}

export async function retrieveLayout(
  organizationId: string,
  surface: LayoutSurface,
  actor: LayoutActor
): Promise<ServiceResult<DashboardLayout>> {
  const viewer = person(surface, actor)
  if (!viewer) return forbidden('You cannot see this page.')
  const layout = await stored(organizationId, surface, viewer.userId)
  const allowed = await tileCheck(
    organizationId,
    surface,
    viewer,
    layout.effective
  )
  return {
    data: {
      object: 'projects.dashboard-layout',
      surface,
      source: layout.source,
      tiles: layout.effective.filter(allowed),
      available: availableTileKeys(surface, viewer),
      canSetOrganizationDefault: viewer.permissions.includes('settings.edit'),
    },
    error: null,
  }
}

/** Puts the tiles this person cannot see back where they were. */
export function withHiddenTiles(
  previous: readonly LayoutTile[],
  next: readonly LayoutTile[],
  visible: (tile: LayoutTile) => boolean
): LayoutTile[] {
  const merged = [...next]
  const taken = new Set(next.map((tile) => tile.id))
  previous.forEach((tile, index) => {
    if (visible(tile) || taken.has(tile.id)) return
    merged.splice(Math.min(index, merged.length), 0, tile)
  })
  return merged
}

export async function saveLayout(
  organizationId: string,
  surface: LayoutSurface,
  input: SaveDashboardLayout,
  actor: LayoutActor
): Promise<ServiceResult<DashboardLayout>> {
  const viewer = person(surface, actor)
  if (!viewer) return forbidden('You cannot see this page.')
  const forOrganization = input.target === 'organization'
  if (forOrganization && !viewer.permissions.includes('settings.edit'))
    return forbidden('Setting the default needs settings.edit.')

  for (const tile of input.tiles) {
    const problem = layoutTileProblem(surface, tile)
    if (problem)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'tiles',
          description: problem,
        }),
      }
  }

  const layout = await stored(organizationId, surface, viewer.userId)
  const previous = forOrganization
    ? (layout.organization ?? defaultLayout(surface))
    : layout.effective
  const allowed = await tileCheck(organizationId, surface, viewer, [
    ...previous,
    ...input.tiles,
  ])
  const refused = input.tiles.find((tile) => !allowed(tile))
  if (refused) {
    const name =
      layoutSection(refused.insightKey)?.name ??
      insightSpec(refused.insightKey)?.name ??
      refused.insightKey
    return forbidden(`You cannot add "${name}".`)
  }

  const tiles = withHiddenTiles(previous, input.tiles, allowed)
  if (tiles.length > LAYOUT_TILE_LIMIT)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'tiles',
        description: `A layout holds ${LAYOUT_TILE_LIMIT} tiles, counting those hidden from you.`,
      }),
    }

  const identity = {
    organizationId,
    key: layoutKey(surface),
    actorUserId: viewer.userId,
  }
  await preferences.writeStored({
    ...identity,
    scopeType: forOrganization ? 'organization' : 'user',
    scopeId: forOrganization ? organizationId : viewer.userId,
    value: { tiles },
  })
  // What they just set is now the default, so they follow it again.
  if (forOrganization)
    await preferences.removeStored({
      ...identity,
      scopeType: 'user',
      scopeId: viewer.userId,
    })
  return retrieveLayout(organizationId, surface, viewer)
}

export async function resetLayout(
  organizationId: string,
  surface: LayoutSurface,
  actor: LayoutActor
): Promise<ServiceResult<DashboardLayout>> {
  const viewer = person(surface, actor)
  if (!viewer) return forbidden('You cannot see this page.')
  await preferences.removeStored({
    organizationId,
    key: layoutKey(surface),
    scopeType: 'user',
    scopeId: viewer.userId,
    actorUserId: viewer.userId,
  })
  return retrieveLayout(organizationId, surface, viewer)
}
