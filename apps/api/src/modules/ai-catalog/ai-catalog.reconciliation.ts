import { resolveCatalogModel } from './ai-catalog.resolver.js'
import * as repository from './ai-catalog.repository.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

export type ExactReconciliationTotals = {
  examined: number
  resolved: number
  executionsUpdated: number
}

export type ExactReconciliationPage = ExactReconciliationTotals & {
  nextCursor: string | null
}

// This administrative pass uses exact resolver matches only. Its explicit
// repository entry point is never exposed through tenant list APIs.
export async function reconcileExactObservations(
  limit = 200,
  startingAfter?: string
): Promise<ExactReconciliationPage> {
  const candidates = await repository.listReconciliationCandidates(
    limit,
    startingAfter
  )
  let resolved = 0
  let executionsUpdated = 0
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
    const outcome = await repository.reconcileObservation({
      tenantId: observation.tenantId,
      id: observation.id,
      action: 'resolve',
      modelKey: match.canonicalModelKey,
      note: 'Exact catalogue reconciliation',
      now: BigInt(nowUnixSeconds()),
    })
    if (outcome) {
      resolved += 1
      executionsUpdated += outcome.executionsUpdated
    }
  }
  return {
    resolved,
    examined: candidates.length,
    executionsUpdated,
    nextCursor:
      candidates.length === limit ? (candidates.at(-1)?.id ?? null) : null,
  }
}

export async function reconcileAllExactObservations(
  pageSize = 200
): Promise<ExactReconciliationTotals> {
  let examined = 0
  let resolved = 0
  let executionsUpdated = 0
  let cursor: string | undefined
  for (;;) {
    const page = await reconcileExactObservations(pageSize, cursor)
    examined += page.examined
    resolved += page.resolved
    executionsUpdated += page.executionsUpdated
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  return { examined, resolved, executionsUpdated }
}
