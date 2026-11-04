import { createModelDiscovery } from './ai-catalog.discovery.js'
import * as repository from './ai-catalog.repository.js'

// Offline maintenance: no HTTP requests in the execution registration path,
// no network work inside catalogue transactions, and no automatic aliases.
export async function enrichModelObservations(
  limit = 200,
  startingAfter?: string
) {
  const observations = await repository.listReconciliationCandidates(
    limit,
    startingAfter
  )
  const discover = createModelDiscovery()
  let enriched = 0
  let failures = 0
  for (const observation of observations) {
    const result = await discover(observation)
    failures += result.failures.length
    if (!result.candidates.length && !result.failures.length) continue
    const saved = await repository.saveObservationEnrichment({
      id: observation.id,
      updatedAt: observation.updatedAt,
      metadata: observation.metadata,
      enrichment: { ...result, checkedAt: Math.floor(Date.now() / 1000) },
    })
    enriched += saved.count
  }
  return {
    enriched,
    failures,
    examined: observations.length,
    nextCursor:
      observations.length === limit ? (observations.at(-1)?.id ?? null) : null,
  }
}
