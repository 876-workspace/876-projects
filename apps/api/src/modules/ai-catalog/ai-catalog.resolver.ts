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
// reviewed observation -> scoped bindings/aliases -> exact key -> global alias
// -> source-qualified external reference.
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
    // A precise observed ID must not be replaced by a coarse legacy modelKey.
    const raw = input.rawModelIdentifier?.trim()
      ? input.rawModelIdentifier
      : input.modelKey
    const candidate = raw?.trim()
    if (!candidate) return unresolved

    // A reviewed, tenant-scoped observation is more specific than any global
    // catalogue name. Include provider so private deployment names cannot leak
    // across serving endpoints represented by distinct routes/providers.
    if (input.tenantId) {
      const observation = await repository.findResolvedObservation({
        tenantId: input.tenantId,
        normalizedIdentifier: normalizeRawModelIdentifier(candidate),
        harnessKey: input.harnessKey ?? null,
        routeKey: input.routeKey ?? null,
        reportedProviderKey: input.reportedProviderKey ?? null,
      })
      if (
        observation?.resolutionStatus === 'resolved' &&
        observation.resolvedModelKey
      ) {
        const row = await repository.findModelRow(observation.resolvedModelKey)
        if (row) return { ...toResolved(row), observationId: observation.id }
      }
    }

    // Serving-provider and harness bindings are scoped identities, not guesses
    // based on a creator prefix. Never fall back to another route's binding.
    const binding = input.reportedProviderKey
      ? await repository.findProviderModelRecord(
          input.reportedProviderKey,
          input.routeKey ?? null,
          candidate
        )
      : input.harnessKey
        ? await repository.findHarnessModelRecord(
            input.harnessKey,
            input.routeKey ?? null,
            candidate
          )
        : null
    if (binding?.modelKey) {
      const row = await repository.findModelRow(binding.modelKey)
      if (row) return toResolved(row)
    }

    const alias = await repository.findAliasRecord(candidate, {
      tenantId: input.tenantId ?? null,
      harnessKey: input.harnessKey ?? null,
      routeKey: input.routeKey ?? null,
    })
    const aliasRow = alias?.modelKey
      ? await repository.findModelRow(alias.modelKey)
      : null
    // An explicit serving namespace must be verified by a provider binding or
    // match the model's native provider. A gateway isn't the model developer.
    const compatible = (row: { providerKey?: string | null }) =>
      !input.reportedProviderKey ||
      row.providerKey === input.reportedProviderKey
    if (aliasRow && alias?.scope !== 'global' && compatible(aliasRow))
      return toResolved(aliasRow)

    const direct = await repository.findModelRow(candidate)
    if (direct && compatible(direct)) return toResolved(direct)
    if (aliasRow && compatible(aliasRow)) return toResolved(aliasRow)

    // Bare external IDs are not globally unique. Require their source namespace.
    if (input.catalogSourceKey) {
      const ref = await repository.findExternalRefRecord(
        input.catalogSourceKey,
        candidate
      )
      if (ref?.entityType === 'model' && ref.entityKey) {
        const row = await repository.findModelRow(ref.entityKey)
        if (row && compatible(row)) return toResolved(row)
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
  familyKey?: string | null
  developerOrgKey?: string | null
  providerKey?: string | null
}): ResolvedCatalogModel {
  return {
    canonicalModelKey: row.key,
    modelFamily: row.familyKey ?? null,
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
