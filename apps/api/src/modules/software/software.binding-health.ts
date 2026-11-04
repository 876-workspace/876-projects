import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './software.repository.js'

/**
 * Periodic binding health check. Bounded and read-only: it counts stale
 * binding links by age and reason and reports bindings whose links all
 * resolve to zero verified files or symbols (orphaned candidates). The
 * check writes nothing, so retries are always safe; maintainers see the
 * same staleness as Software map counts, and orphaned bindings surface
 * through entity review actions.
 */
export type BindingHealthReport = {
  scanned: number
  freshnessCounts: { possiblyStale: number; needsReview: number }
  reasonCounts: Record<string, number>
  agingOver30Days: number
  orphanedBindings: number
}

/** One pass never examines more than this many stale links. */
export const BINDING_HEALTH_SCAN_LIMIT = 200

const DAY_SECONDS = 86_400

export async function bindingHealthReport(
  limit: number = BINDING_HEALTH_SCAN_LIMIT
): Promise<BindingHealthReport> {
  const nowSeconds = nowUnixSeconds()
  const cutoff = BigInt(nowSeconds - DAY_SECONDS)
  const rows = await repository.listStaleBindingLinkRows(cutoff, limit)
  const report: BindingHealthReport = {
    scanned: rows.length,
    freshnessCounts: { possiblyStale: 0, needsReview: 0 },
    reasonCounts: {},
    agingOver30Days: 0,
    orphanedBindings: 0,
  }
  const staleBefore = BigInt(nowSeconds - 30 * DAY_SECONDS)
  for (const row of rows) {
    if (row.freshness === 'needs-review')
      report.freshnessCounts.needsReview += 1
    else if (row.freshness === 'possibly-stale')
      report.freshnessCounts.possiblyStale += 1
    const reason = row.freshnessReason ?? 'unknown'
    report.reasonCounts[reason] = (report.reasonCounts[reason] ?? 0) + 1
    if (row.updatedAt <= staleBefore) report.agingOver30Days += 1
  }
  const bindingIds = [...new Set(rows.map((row) => row.bindingId))]
  if (bindingIds.length > 0) {
    const links = await repository.listBindingLinkStateFor(bindingIds)
    const byBinding = new Map<string, boolean>()
    for (const link of links) {
      byBinding.set(
        link.bindingId,
        (byBinding.get(link.bindingId) ?? true) &&
          link.freshness === 'needs-review' &&
          link.freshnessReason === 'deleted'
      )
    }
    for (const bindingId of bindingIds) {
      if (byBinding.get(bindingId)) report.orphanedBindings += 1
    }
  }
  return report
}
