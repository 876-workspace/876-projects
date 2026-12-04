import type { MetricRequest, MetricResult } from '@876/projects/metrics'
import type {
  DashboardScope,
  DashboardTile,
  InsightPeriod,
} from '@876/projects/contracts'

import type { InsightListRow, InsightState } from '@/design-system/insights'
import type { NextIssuesState } from '@/features/projects/components/next-issues-tile'

/** What one tile draws. Plain data, so the server can hand it to the browser. */
export type TileData =
  | { kind: 'metrics'; results: MetricResult[] }
  | { kind: 'list'; rows: InsightListRow[]; seeAllHref?: string }
  | { kind: 'next-issues'; state: NextIssuesState }
  | { kind: 'state'; state: InsightState }

export const scopeKey = (scope: DashboardScope) =>
  'id' in scope ? `${scope.type}:${scope.id}` : scope.type

/** Tiles that ask for the same numbers share data; size and order do not matter. */
export const tileDataKey = (
  tile: Pick<DashboardTile, 'insightKey' | 'scope' | 'period'>
) => `${tile.insightKey}|${scopeKey(tile.scope)}|${tile.period ?? ''}`

export const DEFAULT_PERIOD: InsightPeriod = 'last-30-days'

export const PERIOD_LABELS: Record<InsightPeriod, string> = {
  'last-7-days': 'Last 7 days',
  'last-30-days': 'Last 30 days',
  'last-90-days': 'Last 90 days',
  'this-month': 'This month',
  'this-quarter': 'This quarter',
}

/** The most metrics one query may ask for. */
const BATCH_LIMIT = 12

export type MetricBatch = {
  scope: DashboardScope
  requests: MetricRequest[]
}

export type MetricBatchPlan = {
  batches: MetricBatch[]
  /** For each tile data key, where its results are: batch and position. */
  slots: Map<string, Array<{ batch: number; index: number }>>
}

/**
 * Groups the metrics of every tile into one query per scope, asking for each
 * distinct request once. A scope needing more than one query allows is split.
 */
export function planMetricBatches(
  tiles: readonly DashboardTile[],
  requestsFor: (tile: DashboardTile) => readonly MetricRequest[]
): MetricBatchPlan {
  const batches: MetricBatch[] = []
  const placed = new Map<string, { batch: number; index: number }>()
  const open = new Map<string, number>()
  const slots: MetricBatchPlan['slots'] = new Map()

  for (const tile of tiles) {
    const requests = requestsFor(tile)
    if (requests.length === 0) continue
    const scope = scopeKey(tile.scope)
    slots.set(
      tileDataKey(tile),
      requests.map((request) => {
        const identity = `${scope}|${JSON.stringify(request)}`
        const existing = placed.get(identity)
        if (existing) return existing
        let batch = open.get(scope)
        if (batch === undefined || batches[batch]!.requests.length >= BATCH_LIMIT) {
          batch = batches.push({ scope: tile.scope, requests: [] }) - 1
          open.set(scope, batch)
        }
        const slot = {
          batch,
          index: batches[batch]!.requests.push(request) - 1,
        }
        placed.set(identity, slot)
        return slot
      })
    )
  }
  return { batches, slots }
}
