/**
 * Turns the module widgets chosen on the old settings page into Home layout
 * tiles: shared widgets into the organization's default, personal ones into
 * that person's layout. A layout that already exists is left as it is, so a
 * second run adds nothing.
 */
import {
  defaultLayout,
  layoutTileSchema,
  LAYOUT_TILE_LIMIT,
  MODULE_WIDGET_KEY,
  type LayoutTile,
} from '@876/projects/contracts'

export type WidgetRow = {
  id: string
  organizationId: string
  userId: string | null
  kind: string
  moduleId: string
  config: unknown
  position: number
  createdAt: bigint | number
}

export type ExistingLayout = {
  organizationId: string
  scopeType: string
  scopeId: string
  tiles: LayoutTile[]
}

export type PlannedLayout = {
  organizationId: string
  scopeType: 'organization' | 'user'
  scopeId: string
  tiles: LayoutTile[]
}

export type ConversionPlan = {
  writes: PlannedLayout[]
  /** Widgets that are not carried over, and why. */
  skipped: { widgetId: string; reason: string }[]
}

function toTile(row: WidgetRow): LayoutTile | null {
  const title = (row.config as { title?: unknown } | null)?.title
  const parsed = layoutTileSchema.safeParse({
    id: `widget-${row.id}`.slice(0, 64),
    insightKey: MODULE_WIDGET_KEY,
    scope: { type: 'organization' },
    size: 'compact',
    widget: {
      moduleId: row.moduleId,
      kind: row.kind,
      ...(typeof title === 'string' && title.trim()
        ? { title: title.trim().slice(0, 120) }
        : {}),
    },
  })
  return parsed.success ? parsed.data : null
}

export function planWidgetConversion(
  widgets: readonly WidgetRow[],
  existing: readonly ExistingLayout[]
): ConversionPlan {
  const plan: ConversionPlan = { writes: [], skipped: [] }
  const ordered = [...widgets].sort(
    (a, b) =>
      a.position - b.position || Number(a.createdAt) - Number(b.createdAt)
  )
  const layoutOf = (
    organizationId: string,
    scopeType: string,
    scopeId: string
  ) =>
    existing.find(
      (layout) =>
        layout.organizationId === organizationId &&
        layout.scopeType === scopeType &&
        layout.scopeId === scopeId
    )

  const add = (base: readonly LayoutTile[], rows: readonly WidgetRow[]) => {
    const tiles = [...base]
    for (const row of rows) {
      const tile = toTile(row)
      if (!tile)
        plan.skipped.push({ widgetId: row.id, reason: 'unknown widget kind' })
      else if (tiles.length >= LAYOUT_TILE_LIMIT)
        plan.skipped.push({ widgetId: row.id, reason: 'layout is full' })
      else tiles.push(tile)
    }
    return tiles
  }

  for (const organizationId of new Set(ordered.map((w) => w.organizationId))) {
    const rows = ordered.filter((w) => w.organizationId === organizationId)
    const shared = rows.filter((w) => w.userId === null)
    const current = layoutOf(organizationId, 'organization', organizationId)
    let organizationTiles = current?.tiles ?? defaultLayout('home')
    if (current)
      for (const row of shared)
        plan.skipped.push({
          widgetId: row.id,
          reason: 'the organization already has a default layout',
        })
    else if (shared.length) {
      organizationTiles = add(organizationTiles, shared)
      plan.writes.push({
        organizationId,
        scopeType: 'organization',
        scopeId: organizationId,
        tiles: organizationTiles,
      })
    }

    const userIds = new Set(rows.flatMap((w) => (w.userId ? [w.userId] : [])))
    for (const userId of userIds) {
      const own = rows.filter((w) => w.userId === userId)
      if (layoutOf(organizationId, 'user', userId)) {
        for (const row of own)
          plan.skipped.push({
            widgetId: row.id,
            reason: 'this person already has a layout',
          })
        continue
      }
      // Home showed shared and personal widgets together, by position.
      const sharedIds = new Set(
        shared.map((w) => `widget-${w.id}`.slice(0, 64))
      )
      const base = organizationTiles.filter((tile) => !sharedIds.has(tile.id))
      const visible = current
        ? own
        : rows.filter((w) => w.userId === null || w.userId === userId)
      plan.writes.push({
        organizationId,
        scopeType: 'user',
        scopeId: userId,
        tiles: add(current ? organizationTiles : base, visible),
      })
    }
  }
  return plan
}
