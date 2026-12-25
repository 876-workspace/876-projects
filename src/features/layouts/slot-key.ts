import { layoutSection, type LayoutTile } from '@876/projects/contracts'

import { tileDataKey } from '@/features/insights/data'

/**
 * Names what a tile shows, so content the server drew is reused while a tile
 * moves or changes size, and dropped when what it reads changes.
 */
export function slotKey(tile: LayoutTile): string {
  if (tile.widget)
    return `widget:${tile.widget.moduleId}:${tile.widget.kind}:${tile.widget.title ?? ''}`
  if (layoutSection(tile.insightKey)) return tile.insightKey
  return `${tile.id}|${tileDataKey(tile)}`
}
