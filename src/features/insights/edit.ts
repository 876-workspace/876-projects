import {
  DASHBOARD_TILE_LIMIT,
  type DashboardScope,
  type DashboardTile,
  type InsightPeriod,
  type InsightSize,
  type InsightSpec,
  type InsightScopeType,
} from '@876/projects/contracts'

export type ScopeOption = { value: string; label: string }

/** The records a tile can be scoped to. */
export type ScopeOptions = Record<'project' | 'goal' | 'team', ScopeOption[]>

export const SCOPE_TYPE_LABELS: Record<InsightScopeType, string> = {
  user: 'Me',
  organization: 'Organization',
  project: 'Project',
  goal: 'Goal',
  team: 'Team',
}

export function scopeLabel(
  scope: DashboardScope,
  options: ScopeOptions
): string {
  if (!('id' in scope)) return SCOPE_TYPE_LABELS[scope.type]
  return (
    options[scope.type].find((option) => option.value === scope.id)?.label ??
    SCOPE_TYPE_LABELS[scope.type]
  )
}

/** The scope a new tile starts with, or `null` when there is nothing to pick. */
export function defaultScope(
  spec: Pick<InsightSpec, 'scopes'>,
  options: ScopeOptions
): DashboardScope | null {
  for (const type of spec.scopes) {
    if (type === 'user' || type === 'organization') return { type }
    const first = options[type][0]
    if (first) return { type, id: first.value }
  }
  return null
}

export function addTile(
  tiles: readonly DashboardTile[],
  spec: InsightSpec,
  options: ScopeOptions,
  id: string
): DashboardTile[] {
  const scope = defaultScope(spec, options)
  if (!scope || tiles.length >= DASHBOARD_TILE_LIMIT) return [...tiles]
  return [
    ...tiles,
    { id, insightKey: spec.key, scope, size: spec.defaultSize },
  ]
}

export const removeTile = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string
): T[] => tiles.filter((tile) => tile.id !== id)

/** Moves a tile to a position; out of range positions stop at the ends. */
export function moveTileTo<T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  position: number
): T[] {
  const next = [...tiles]
  const from = next.findIndex((tile) => tile.id === id)
  if (from < 0) return next
  const [moved] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(position, next.length)), 0, moved!)
  return next
}

/** Moves a tile one place up (-1) or down (1); the ends stay put. */
export const moveTile = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  step: -1 | 1
): T[] =>
  moveTileTo(tiles, id, tiles.findIndex((tile) => tile.id === id) + step)

const change = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  part: Partial<DashboardTile>
): T[] =>
  tiles.map((tile) => (tile.id === id ? { ...tile, ...part } : tile))

export const resizeTile = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  size: InsightSize
) => change(tiles, id, { size })

export const setTileScope = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  scope: DashboardScope
) => change(tiles, id, { scope })

export const setTilePeriod = <T extends DashboardTile>(
  tiles: readonly T[],
  id: string,
  period: InsightPeriod
) => change(tiles, id, { period })
