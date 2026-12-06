import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  HUGGINGFACE_SOURCE,
  HUGGINGFACE_SOURCE_KEY,
  createModelDiscovery,
  huggingFaceExternalUrl,
} from './ai-catalog.discovery.js'
import * as repository from './ai-catalog.repository.js'

const log = getLogger('ai-catalog-enrichment')

export async function ensureHuggingFaceCatalogSource(now?: bigint) {
  const ts = now ?? (toDbUnixSeconds(nowUnixSeconds()) as bigint)
  return repository.ensureCatalogSource({
    id: generateId('aiCatalogSource'),
    key: HUGGINGFACE_SOURCE.key,
    name: HUGGINGFACE_SOURCE.name,
    type: HUGGINGFACE_SOURCE.type,
    enabled: true,
    priority: HUGGINGFACE_SOURCE.priority,
    createdAt: ts,
    updatedAt: ts,
  })
}

export async function recordHuggingFaceExternalRef(input: {
  modelKey: string
  repo: string
  now?: bigint
}) {
  const ts = input.now ?? (toDbUnixSeconds(nowUnixSeconds()) as bigint)
  await ensureHuggingFaceCatalogSource(ts)
  return repository.upsertExternalRef({
    id: generateId('aiCatalogExternalRef'),
    entityType: 'model',
    entityKey: input.modelKey,
    sourceKey: HUGGINGFACE_SOURCE_KEY,
    externalId: input.repo,
    externalUrl: huggingFaceExternalUrl(input.repo),
    firstSeenAt: ts,
    lastSeenAt: ts,
  })
}

async function resolveHuggingFaceModelKey(
  resolvedModelKey: string | null,
  repo: string
): Promise<string | null> {
  if (resolvedModelKey) return resolvedModelKey
  const exact = await repository.findModelRow(repo)
  if (exact) return exact.key
  const slash = repo.indexOf('/')
  if (slash <= 0 || slash === repo.length - 1) return null
  const org = repo.slice(0, slash).toLowerCase()
  const bare = repo.slice(slash + 1).toLowerCase()
  const byBare = await repository.findModelRow(bare)
  if (!byBare) return null
  const owner = (byBare.developerOrgKey ?? byBare.providerKey)?.toLowerCase()
  return owner === org ? byBare.key : null
}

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
  let hfSourceEnsured = false
  for (const observation of observations) {
    const result = await discover(observation)
    failures += result.failures.length
    if (!result.candidates.length && !result.failures.length) continue
    const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
    for (const candidate of result.candidates) {
      if (candidate.source !== HUGGINGFACE_SOURCE_KEY) continue
      if (!hfSourceEnsured) {
        await ensureHuggingFaceCatalogSource(now)
        hfSourceEnsured = true
      }
      const modelKey = await resolveHuggingFaceModelKey(
        observation.resolvedModelKey,
        candidate.sourceModelId
      )
      if (!modelKey) continue
      try {
        await repository.upsertExternalRef({
          id: generateId('aiCatalogExternalRef'),
          entityType: 'model',
          entityKey: modelKey,
          sourceKey: HUGGINGFACE_SOURCE_KEY,
          externalId: candidate.sourceModelId,
          externalUrl: huggingFaceExternalUrl(candidate.sourceModelId),
          firstSeenAt: now,
          lastSeenAt: now,
        })
      } catch (error) {
        log.warn(
          { err: error, modelKey, externalId: candidate.sourceModelId },
          'ai_catalog_hf_external_ref_skipped'
        )
      }
    }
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
