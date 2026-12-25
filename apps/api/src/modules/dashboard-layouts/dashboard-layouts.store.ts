import {
  layoutTileSchema,
  type LayoutSurface,
  type LayoutTile,
} from '@876/projects/contracts'

export const layoutKey = (surface: LayoutSurface) =>
  `dashboards.layout.${surface}`

/** Keeps every stored tile that has a tile's shape. */
export function readStoredTiles(value: unknown): LayoutTile[] {
  const tiles = (value as { tiles?: unknown } | null)?.tiles
  if (!Array.isArray(tiles)) return []
  return tiles.flatMap((entry) => {
    const parsed = layoutTileSchema.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  })
}
