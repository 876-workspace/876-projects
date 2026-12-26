import { normalizeRawModelIdentifier } from '@876/projects/ai-runtime'
import {
  findCatalogModel,
  namesModelDeveloper,
  resolveHarnessKey,
} from '@876/projects/shared/ai-branding/index'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { extractImpliedEffort, splitEffortSuffix } from './ai-catalog.effort.js'
import * as repository from './ai-catalog.repository.js'

export { extractImpliedEffort, splitEffortSuffix } from './ai-catalog.effort.js'
export { findShownModel } from './ai-catalog.lookup.js'

const log = getLogger('ai-catalog-resolver')

export type ResolvedCatalogModel = {
  // Canonical model key, or null when the identifier is unknown. Raw values
  // are never rewritten; unknown identifiers become observations.
  canonicalModelKey: string | null
  modelFamily: string | null
  modelDeveloperOrgKey: string | null
  nativeModelProviderKey: string | null
  observationId: string | null
  impliedEffort: string | null
}

/** Every model's matching fields, for a caller that names many ids at once. */
export function listModelIdentities(
  client?: Parameters<typeof repository.listModelIdentities>[0]
) {
  return repository.listModelIdentities(client)
}

async function resolveCoreLookup(
  candidate: string,
  input: {
    tenantId?: string | null
    harnessKey?: string | null
    routeKey?: string | null
    reportedProviderKey?: string | null
  }
): Promise<ResolvedCatalogModel | null> {
  // Step 2: Serving-provider and harness bindings are scoped identities, not
  // guesses based on a creator prefix. Never fall back to another route's binding.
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
    if (row) {
      const impliedEffort = input.reportedProviderKey
        ? null
        : extractImpliedEffort(binding)
      return toResolved(row, impliedEffort)
    }
  }

  // Steps 3–5: scoped alias -> exact model key -> global alias.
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
    !input.reportedProviderKey || row.providerKey === input.reportedProviderKey
  if (aliasRow && alias?.scope !== 'global' && compatible(aliasRow))
    return toResolved(aliasRow)

  const direct = await repository.findModelRow(candidate)
  if (direct && compatible(direct)) return toResolved(direct)
  if (aliasRow && compatible(aliasRow)) return toResolved(aliasRow)

  return null
}

// A gateway or vendor prefix, a build or a variant around a catalog name. A
// serving provider must still be the model's own, unless the prefix names the
// developer.
async function resolvePrefixedModel(
  candidate: string,
  reportedProviderKey: string | null | undefined
): Promise<ResolvedCatalogModel | null> {
  try {
    const found = findCatalogModel(
      candidate,
      await repository.listModelIdentities()
    )
    if (
      !found ||
      (reportedProviderKey &&
        found.providerKey !== reportedProviderKey &&
        !namesModelDeveloper(candidate, found))
    )
      return null
    const row = await repository.findModelRow(found.key)
    return row ? toResolved(row) : null
  } catch (error) {
    // The caller still records the observation.
    log.warn({ err: error }, 'ai_catalog_prefixed_lookup_failed')
    return null
  }
}

// Resolves a harness-reported model identifier to the canonical catalogue:
// reviewed observation -> scoped bindings/aliases -> exact key -> global alias
// -> source-qualified external reference -> effort-in-model-id split (D08)
// -> the id without its prefix, build or variant.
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
  /** False keeps a prefixed id unresolved, so usage is priced as before. */
  matchPrefixedId?: boolean
}): Promise<ResolvedCatalogModel> {
  const unresolved: ResolvedCatalogModel = {
    canonicalModelKey: null,
    modelFamily: null,
    modelDeveloperOrgKey: null,
    nativeModelProviderKey: null,
    observationId: null,
    impliedEffort: null,
  }
  try {
    // A precise observed ID must not be replaced by a coarse legacy modelKey.
    const raw = input.rawModelIdentifier?.trim()
      ? input.rawModelIdentifier
      : input.modelKey
    const candidate = raw?.trim()
    if (!candidate) return unresolved

    // 1. A reviewed, tenant-scoped observation is more specific than any global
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

    // 2–5. Bindings, scoped alias, exact model key, global alias.
    const coreMatch = await resolveCoreLookup(candidate, input)
    if (coreMatch) return coreMatch

    // 5b. Strip a matching harness prefix (e.g. "opencode/claude-sonnet-5-5")
    // and retry alias/exact lookup before recording an observation.
    if (input.harnessKey && !input.reportedProviderKey) {
      const slash = candidate.indexOf('/')
      if (slash > 0 && slash < candidate.length - 1) {
        const prefix = candidate.slice(0, slash).trim()
        const stripped = candidate.slice(slash + 1).trim()
        if (
          stripped &&
          resolveHarnessKey(prefix) === resolveHarnessKey(input.harnessKey)
        ) {
          const strippedMatch = await resolveCoreLookup(stripped, input)
          if (strippedMatch) return strippedMatch
        }
      }
    }

    const compatible = (row: { providerKey?: string | null }) =>
      !input.reportedProviderKey ||
      row.providerKey === input.reportedProviderKey

    // 6. Bare external IDs are not globally unique. Require their source namespace.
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

    const matchPrefixed = input.matchPrefixedId !== false

    // 6b. Effort inside model names (D08): on harnesses flagged with
    // `effortInModelId`, strip a canonical `-<effort>` suffix and resolve the
    // base identifier through steps 2–5 without recording an observation.
    const harness = input.harnessKey
      ? await repository.findHarness(input.harnessKey)
      : null
    const split = harness?.effortInModelId ? splitEffortSuffix(candidate) : null
    if (split) {
      const baseMatch = await resolveCoreLookup(split.base, input)
      if (baseMatch) return { ...baseMatch, impliedEffort: split.effort }
    }

    // 6c. The id without its gateway or vendor prefix, build or variant.
    if (matchPrefixed) {
      const whole = await resolvePrefixedModel(
        candidate,
        input.reportedProviderKey
      )
      if (whole) return whole
      const base = split
        ? await resolvePrefixedModel(split.base, input.reportedProviderKey)
        : null
      if (split && base) return { ...base, impliedEffort: split.effort }
    }

    // 7. Record an observation under the full raw identifier.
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

function toResolved(
  row: {
    key: string
    familyKey?: string | null
    developerOrgKey?: string | null
    providerKey?: string | null
  },
  impliedEffort: string | null = null
): ResolvedCatalogModel {
  return {
    canonicalModelKey: row.key,
    modelFamily: row.familyKey ?? null,
    modelDeveloperOrgKey: row.developerOrgKey ?? null,
    nativeModelProviderKey: row.providerKey ?? null,
    observationId: null,
    impliedEffort,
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
