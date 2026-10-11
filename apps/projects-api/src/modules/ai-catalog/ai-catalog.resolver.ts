import { normalizeRawModelIdentifier } from '@876/projects/ai-runtime'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './ai-catalog.repository.js'

const log = getLogger('ai-catalog-resolver')

export type ResolvedCatalogModel = {
  // Canonical model key, or null when the identifier is unknown. Raw values
  // are never rewritten; unknown identifiers become observations.
  canonicalModelKey: string | null
  modelFamily: string | null
  modelDeveloperOrgKey: string | null
  nativeModelProviderKey: string | null
  observationId: string | null
}

// Resolves a harness-reported model identifier to the canonical catalogue:
// exact key -> harness-scoped alias -> global alias -> external reference.
// Unknown identifiers create (or bump) an AiModelObservation and resolve to
// null. Never throws: resolution failure must not fail execution tracking.
export async function resolveCatalogModel(input: {
  tenantId?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  harnessKey?: string | null
  routeKey?: string | null
  reportedProviderKey?: string | null
  catalogSourceKey?: string | null
  recordObservation?: boolean
}): Promise<ResolvedCatalogModel> {
  const unresolved: ResolvedCatalogModel = {
    canonicalModelKey: null,
    modelFamily: null,
    modelDeveloperOrgKey: null,
    nativeModelProviderKey: null,
    observationId: null,
  }
  try {
    const candidates = [input.modelKey, input.rawModelIdentifier].filter(
      (value): value is string =>
        value !== null && value !== undefined && value.trim() !== ''
    )
    for (const candidate of candidates) {
      const direct = await repository.findModelRow(candidate.trim())
      if (direct) return toResolved(direct)
    }

    for (const candidate of candidates) {
      const alias = await repository.findAliasRecord(candidate.trim(), {
        tenantId: input.tenantId ?? null,
        harnessKey: input.harnessKey ?? null,
        routeKey: input.routeKey ?? null,
      })
      if (alias?.modelKey) {
        const row = await repository.findModelRow(alias.modelKey)
        if (row) return toResolved(row)
      }
    }

    for (const candidate of candidates) {
      const ref = await repository.findExternalRefRecord(
        input.catalogSourceKey ?? null,
        candidate.trim()
      )
      if (ref?.entityType === 'model' && ref.entityKey) {
        const row = await repository.findModelRow(ref.entityKey)
        if (row) return toResolved(row)
      }
    }

    const raw = input.rawModelIdentifier || input.modelKey || null
    if (raw?.trim() && input.tenantId) {
      const observation = await repository.findResolvedObservation({
        tenantId: input.tenantId,
        normalizedIdentifier: normalizeRawModelIdentifier(raw),
        harnessKey: input.harnessKey ?? null,
        routeKey: input.routeKey ?? null,
      })
      if (
        observation?.resolutionStatus === 'resolved' &&
        observation.resolvedModelKey
      ) {
        const model = await repository.findModelRow(
          observation.resolvedModelKey
        )
        if (model)
          return { ...toResolved(model), observationId: observation.id }
      }
    }
    if (raw?.trim() && input.recordObservation !== false) {
      const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
      const normalized = normalizeRawModelIdentifier(raw)
      const observation = await repository.upsertObservationRecord({
        id: generateId('aiModelObservation'),
        tenantId: input.tenantId ?? null,
        rawModelIdentifier: raw,
        normalizedIdentifier: normalized,
        harnessKey: input.harnessKey ?? null,
        routeKey: input.routeKey ?? null,
        reportedProviderKey: input.reportedProviderKey ?? null,
        firstSeenAt: now,
        lastSeenAt: now,
        metadata: null,
        createdAt: now,
        updatedAt: now,
      })
      return { ...unresolved, observationId: observation.id }
    }
    return unresolved
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_resolve_failed')
    return unresolved
  }
}

function toResolved(row: {
  key: string
  family?: string | null
  developerOrgKey?: string | null
  providerKey?: string | null
}): ResolvedCatalogModel {
  return {
    canonicalModelKey: row.key,
    modelFamily: row.family ?? null,
    modelDeveloperOrgKey: row.developerOrgKey ?? null,
    nativeModelProviderKey: row.providerKey ?? null,
    observationId: null,
  }
}

// Resolves harness stewardship for reporting (model developer vs harness
// vendor vs inference provider stay distinct).
export async function resolveHarnessOrg(
  harnessKey: string | null | undefined
): Promise<string | null> {
  if (!harnessKey) return null
  try {
    const row = await repository.findHarness(harnessKey)
    return row?.organizationKey ?? null
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_harness_org_failed')
    return null
  }
}
