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

export const removeTile = (
  tiles: readonly DashboardTile[],
  id: string
): DashboardTile[] => tiles.filter((tile) => tile.id !== id)

/** Moves a tile one place up (-1) or down (1); the ends stay put. */
export function moveTile(
  tiles: readonly DashboardTile[],
  id: string,
  step: -1 | 1
): DashboardTile[] {
  const next = [...tiles]
  const from = next.findIndex((tile) => tile.id === id)
  const to = from + step
  if (from < 0 || to < 0 || to >= next.length) return next
  ;[next[from], next[to]] = [next[to]!, next[from]!]
  return next
}

const change = (
  tiles: readonly DashboardTile[],
  id: string,
  part: Partial<DashboardTile>
): DashboardTile[] =>
  tiles.map((tile) => (tile.id === id ? { ...tile, ...part } : tile))

export const resizeTile = (
  tiles: readonly DashboardTile[],
  id: string,
  size: InsightSize
) => change(tiles, id, { size })

export const setTileScope = (
  tiles: readonly DashboardTile[],
  id: string,
  scope: DashboardScope
) => change(tiles, id, { scope })

export const setTilePeriod = (
  tiles: readonly DashboardTile[],
  id: string,
  period: InsightPeriod
) => change(tiles, id, { period })
