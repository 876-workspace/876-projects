import { z } from 'zod'

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const tileSizeSchema = z.enum([
  'kpi',
  'card',
  'half',
  'wide',
  'banner',
  'full',
])
export type TileSize = z.infer<typeof tileSizeSchema>

// Six-column grid; row unit 160px, gap 16px.
export const TILE_SPANS: Record<
  TileSize,
  { columns: 2 | 3 | 4 | 6; rows: 1 | 2 }
> = {
  kpi: { columns: 2, rows: 1 },
  card: { columns: 2, rows: 2 },
  half: { columns: 3, rows: 2 },
  wide: { columns: 4, rows: 2 },
  banner: { columns: 6, rows: 1 },
  full: { columns: 6, rows: 2 },
}

export const tileKindSchema = z.enum([
  'metric',
  'chart',
  'list',
  'actions',
  'notice',
  'quick-actions',
  'report',
])
export type TileKind = z.infer<typeof tileKindSchema>

export type TileZone = 'notices' | 'actions' | 'grid'

export type TileDefinition = {
  key: string
  title: string
  kind: TileKind
  sizes: TileSize[]
  defaultSize: TileSize
  zone: TileZone
  metrics: string[]
  permission?: string
  requires?: { modules: string[] }
}

export function defineTile<const T extends TileDefinition>(tile: T): T {
  if (!kebabKeySchema.safeParse(tile.key).success)
    throw new Error(`Tile key "${tile.key}" must be kebab-case.`)
  if (tile.sizes.length === 0)
    throw new Error(`Tile "${tile.key}" must allow at least one size.`)
  if (!tile.sizes.includes(tile.defaultSize))
    throw new Error(
      `Tile "${tile.key}" default size "${tile.defaultSize}" is not an allowed size.`
    )

  return tile
}

export type DashboardLayout = {
  key: string
  notices: string[]
  actions: string[]
  grid: Array<{ tile: string; size?: TileSize }>
}

export type ResolvedDashboard = {
  key: string
  notices: TileDefinition[]
  actions: TileDefinition[]
  grid: Array<{ tile: TileDefinition; size: TileSize }>
}

/** Drops unknown tiles, tiles in the wrong zone, tiles the viewer lacks permission or modules for,
 *  and sizes the tile does not allow (falls back to defaultSize). Pure; never throws. */
export function resolveDashboard(
  layout: DashboardLayout,
  catalog: readonly TileDefinition[],
  viewer: { permissions: readonly string[]; modules: readonly string[] }
): ResolvedDashboard {
  const byKey = new Map(catalog.map((tile) => [tile.key, tile]))

  function visible(key: string, zone: TileZone): TileDefinition | null {
    const tile = byKey.get(key)
    if (!tile || tile.zone !== zone) return null
    if (tile.permission && !viewer.permissions.includes(tile.permission))
      return null
    if (
      tile.requires &&
      !tile.requires.modules.every((module) => viewer.modules.includes(module))
    )
      return null

    return tile
  }

  const pick = (keys: readonly string[], zone: TileZone) =>
    keys.flatMap((key) => visible(key, zone) ?? [])

  return {
    key: layout.key,
    notices: pick(layout.notices, 'notices'),
    actions: pick(layout.actions, 'actions'),
    grid: layout.grid.flatMap((entry) => {
      const tile = visible(entry.tile, 'grid')
      if (!tile) return []
      const size =
        entry.size && tile.sizes.includes(entry.size)
          ? entry.size
          : tile.defaultSize

      return [{ tile, size }]
    }),
  }
}
