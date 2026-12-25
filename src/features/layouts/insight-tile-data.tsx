import type { DashboardTile } from '@876/projects/contracts'

import { insightDefinition } from '@/features/insights/catalog'
import {
  DEFAULT_PERIOD,
  PERIOD_LABELS,
  tileDataKey,
} from '@/features/insights/data'
import { scopeLabel, type ScopeOptions } from '@/features/insights/edit'
import { loadTileData } from '@/features/insights/load'

/** One insight on a page, reading only what it shows. */
export async function InsightTileData({
  orgId,
  userId,
  tile,
  options,
  caption,
}: {
  orgId: string
  userId: string
  tile: DashboardTile
  /** Names for scopes that point at a record. */
  options: ScopeOptions | Promise<ScopeOptions>
  /** Replaces the scope name, as on a project. */
  caption?: string
}) {
  const definition = insightDefinition(tile.insightKey)
  if (!definition) return null
  const [data, scopes] = await Promise.all([
    loadTileData(orgId, userId, [tile]),
    options,
  ])
  const Insight = definition.render
  return (
    <Insight
      title={definition.name}
      size={tile.size}
      caption={[
        caption ?? scopeLabel(tile.scope, scopes),
        definition.periods
          ? PERIOD_LABELS[tile.period ?? DEFAULT_PERIOD]
          : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      data={data[tileDataKey(tile)]}
    />
  )
}
