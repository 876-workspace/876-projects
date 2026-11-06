import { resolveCatalogModel } from './ai-catalog.resolver.js'
import * as repository from './ai-catalog.repository.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

// This administrative pass uses exact resolver matches only. Its explicit
// repository entry point is never exposed through tenant list APIs.
export async function reconcileExactObservations(
  limit = 200,
  startingAfter?: string
) {
  const candidates = await repository.listReconciliationCandidates(
    limit,
    startingAfter
  )
  let resolved = 0
  for (const observation of candidates) {
    if (!observation.tenantId) continue
    const match = await resolveCatalogModel({
      tenantId: observation.tenantId,
      rawModelIdentifier: observation.rawModelIdentifier,
      harnessKey: observation.harnessKey,
      routeKey: observation.routeKey,
      reportedProviderKey: observation.reportedProviderKey,
      recordObservation: false,
    })
    if (!match.canonicalModelKey) continue
    await repository.reconcileObservation({
      tenantId: observation.tenantId,
      id: observation.id,
      action: 'resolve',
      modelKey: match.canonicalModelKey,
      note: 'Exact catalogue reconciliation',
      now: BigInt(nowUnixSeconds()),
    })
    resolved += 1
  }
  return {
    resolved,
    examined: candidates.length,
    nextCursor:
      candidates.length === limit ? (candidates.at(-1)?.id ?? null) : null,
  }
}
