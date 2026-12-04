import {
  readDashboardDisplay,
  type DashboardTile,
  type SavedView,
} from '@876/projects/contracts'

export type Dashboard = {
  id: string
  name: string
  tiles: DashboardTile[]
  home: boolean
  /** Saved tiles that no longer validate and were left out. */
  invalidParts: string[]
}

export function toDashboard(view: SavedView): Dashboard {
  const { display, dropped } = readDashboardDisplay(view.display)
  return {
    id: view.id,
    name: view.name,
    tiles: display.tiles,
    home: display.home,
    invalidParts: view.invalidParts ?? dropped,
  }
}

/** The viewer's own dashboards among the saved views the service listed. */
export function ownDashboards(
  views: readonly SavedView[],
  userId: string
): Dashboard[] {
  return views
    .filter(
      (view) =>
        view.subjectType === 'dashboard' && view.ownerUserId === userId
    )
    .map(toDashboard)
}

/** A name for a copy that fits the saved-view limit. */
export const copyName = (name: string) => `${name.slice(0, 113)} (copy)`
