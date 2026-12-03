import { CATALOG_LAUNCH_IDS } from '@876/projects/ai-catalog/seed'
import {
  DELIVERY_PROVIDERS,
  DELIVERY_HARNESSES,
  DELIVERY_MODELS,
  DELIVERY_ROUTES,
  DELIVERY_HARNESS_ROUTES,
  findDeliveryHarness,
  findDeliveryModel,
  findDeliveryProvider,
  findDeliveryRoute,
  isDeliveryRouteForHarness,
  listDeliveryHarnessRoutes,
} from '@876/projects/delivery-catalog'
import { resolveHarnessKey } from '@876/projects/shared/ai-branding/index'
import type {
  AiHarness,
  AiHarnessRoute,
  AiModel,
  AiProvider,
  AiRoute,
  ResolvedAiAttribution,
} from '@876/projects/contracts'
import type { ServiceResult } from '../../http/result.js'
import {
  aiProviderModelSchema,
  recordDiscoveredHarnessModelsResultSchema,
  type AiObservationResolutionInput,
  type AiCatalogUsageKind,
  type DiscoveredModelSource,
  type RecordDiscoveredHarnessModelsInput,
  type RecordDiscoveredHarnessModelsResult,
  aiCatalogUsageSummarySchema,
} from '@876/projects/ai-runtime'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import { DISCOVERED_SOURCE_PRECEDENCE } from './ai-catalog.discovered-repository.js'
import * as repository from './ai-catalog.repository.js'
import { resolveCatalogModel } from './ai-catalog.resolver.js'
import type {
  AiHarnessRouteRow,
  AiHarnessRow,
  AiModelRow,
  AiProviderRow,
  AiRouteRow,
} from './ai-catalog.serializers.js'
import {
  serializeAiAttribution,
  serializeAiDiscoveredHarnessModel,
  serializeAiHarness,
  serializeAiHarnessModel,
  serializeAiHarnessRoute,
  serializeAiModel,
  serializeAiModelObservation,
  serializeAiOrganization,
  serializeAiProvider,
  serializeAiRoute,
} from './ai-catalog.serializers.js'
import type {
  CatalogListQuery,
  ResolveAttributionBody,
} from './ai-catalog.schemas.js'
import { getError } from '../../http/errors.js'
import { aiRuntimeOptionsResolutionSchema } from '@876/projects/ai-runtime'

// Database-first with code-catalog projection: the DB registry is the source
// of truth once seeded, while the compiled catalog keeps resolving historical
// keys no migration has (yet) absorbed. Projected rows carry a `code:` id so
// they are never mistaken for registry records.
function projectCodeProvider(key: string): AiProviderRow | null {
  const found = findDeliveryProvider(key)
  if (!found) return null
  return {
    id: `code:${found.key}`,
    key: found.key,
    name: found.name,
    iconKey: found.iconKey,
    createdAt: 0,
    updatedAt: 0,
  }
}

function projectCodeHarness(key: string): AiHarnessRow | null {
  const found = findDeliveryHarness(resolveHarnessKey(key))
  if (!found) return null
  return {
    id: `code:${found.key}`,
    key: found.key,
    name: found.name,
    iconKey: found.iconKey,
    providerKey: found.providerKey ?? null,
    capabilities: [],
    createdAt: 0,
    updatedAt: 0,
  }
}

function projectCodeModel(key: string): AiModelRow | null {
  const found = findDeliveryModel(key)
  if (!found) return null
  return {
    id: `code:${found.key}`,
    key: found.key,
    name: found.name,
    providerKey: found.providerKey,
    iconKey: found.iconKey ?? null,
    aliases: [],
    createdAt: 0,
    updatedAt: 0,
  }
}

function projectCodeRoute(key: string): AiRouteRow | null {
  const found = findDeliveryRoute(key)
  if (!found) return null
  return {
    id: `code:${found.key}`,
    key: found.key,
    name: found.name,
    gatewayProviderKey: found.gatewayProviderKey,
    createdAt: 0,
    updatedAt: 0,
  }
}

function projectCodeHarnessRoute(
  harnessKey: string,
  routeKey: string
): AiHarnessRouteRow | null {
  if (!isDeliveryRouteForHarness(harnessKey, routeKey)) return null
  const entry = listDeliveryHarnessRoutes(harnessKey).find(
    (candidate) => candidate.routeKey === routeKey
  )
  if (!entry) return null
  return {
    id: `code:${harnessKey}:${routeKey}`,
    harnessKey,
    routeKey,
    providerKey: entry.providerKey,
    createdAt: 0,
  }
}

function catalogProjection<T>(
  rows: T[],
  compiled: T[],
  identity: (row: T) => string
): T[] {
  const entries = new Map(compiled.map((row) => [identity(row), row]))
  for (const row of rows) entries.set(identity(row), row)
  return [...entries.values()].sort((left, right) =>
    identity(left).localeCompare(identity(right))
  )
}

export async function listProviders(
  organizationId: string
): Promise<ServiceResult<AiProvider[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listProviders()
  return {
    data: catalogProjection(
      rows,
      DELIVERY_PROVIDERS.flatMap((row) => projectCodeProvider(row.key) ?? []),
      (row) => row.key
    ).map(serializeAiProvider),
    error: null,
  }
}

export async function listHarnesses(
  organizationId: string
): Promise<ServiceResult<AiHarness[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listHarnesses()
  return {
    data: catalogProjection(
      rows,
      DELIVERY_HARNESSES.flatMap((row) => projectCodeHarness(row.key) ?? []),
      (row) => row.key
    ).map(serializeAiHarness),
    error: null,
  }
}

export async function listModels(
  organizationId: string
): Promise<ServiceResult<AiModel[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listModels()
  return {
    data: catalogProjection(
      rows,
      DELIVERY_MODELS.flatMap((row) => projectCodeModel(row.key) ?? []),
      (row) => row.key
    ).map(serializeAiModel),
    error: null,
  }
}

export async function listRoutes(
  organizationId: string
): Promise<ServiceResult<AiRoute[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listRoutes()
  return {
    data: catalogProjection(
      rows,
      DELIVERY_ROUTES.flatMap((row) => projectCodeRoute(row.key) ?? []),
      (row) => row.key
    ).map(serializeAiRoute),
    error: null,
  }
}

export async function listHarnessRoutes(
  organizationId: string
): Promise<ServiceResult<AiHarnessRoute[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listHarnessRoutes()
  return {
    data: catalogProjection(
      rows,
      DELIVERY_HARNESS_ROUTES.flatMap(
        (row) => projectCodeHarnessRoute(row.harnessKey, row.routeKey) ?? []
      ),
      (row) => `${row.harnessKey}:${row.routeKey}`
    ).map(serializeAiHarnessRoute),
    error: null,
  }
}

export async function resolveAttribution(
  organizationId: string,
  body: ResolveAttributionBody
): Promise<ServiceResult<ResolvedAiAttribution>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const harness: AiHarnessRow | null = body.harnessKey
    ? ((await repository.findHarness(body.harnessKey)) ??
      projectCodeHarness(body.harnessKey))
    : null
  const model: AiModelRow | null = body.modelKey
    ? ((await repository.findModel(body.modelKey)) ??
      projectCodeModel(body.modelKey))
    : null
  const route: AiRouteRow | null = body.routeKey
    ? ((await repository.findRoute(body.routeKey)) ??
      projectCodeRoute(body.routeKey))
    : null
  const harnessRoute: AiHarnessRouteRow | null =
    body.harnessKey && body.routeKey
      ? ((await repository.findHarnessRoute(body.harnessKey, body.routeKey)) ??
        projectCodeHarnessRoute(body.harnessKey, body.routeKey))
      : null
  // Model creator wins over inference gateway; native harness routes supply
  // the provider when an observed model has not entered the catalog yet.
  const providerKey =
    model?.providerKey ??
    route?.gatewayProviderKey ??
    harnessRoute?.providerKey ??
    null
  const provider: AiProviderRow | null = providerKey
    ? ((await repository.findProvider(providerKey)) ??
      projectCodeProvider(providerKey))
    : null
  return {
    data: serializeAiAttribution({
      provider,
      harness,
      model,
      route,
      harnessRoute,
    }),
    error: null,
  }
}

const LAUNCH_ID_TO_CATALOG_HARNESS: ReadonlyMap<string, string> = new Map(
  Object.entries(CATALOG_LAUNCH_IDS).map(([catalogKey, launchId]) => [
    launchId.toLowerCase(),
    catalogKey,
  ])
)

/**
 * Normalizes a CLI launch harness id (e.g. `codex`, `agy`, `claude`, `grok`)
 * or catalog harness key to its canonical catalog `AiHarness.key`.
 */
export function canonicalCatalogHarnessKey(raw: string): string {
  const trimmed = raw.trim()
  const lower = trimmed.toLowerCase()
  return LAUNCH_ID_TO_CATALOG_HARNESS.get(lower) ?? resolveHarnessKey(trimmed)
}

function toRepositoryFilters(query: CatalogListQuery) {
  return {
    q: query.q,
    providerKey: query.provider,
    organizationKey: query.organization,
    family: query.family,
    lifecycle: query.lifecycle,
    status: query.status,
    kind: query.kind,
    capability: query.capability,
    harnessKey: query.harness,
    routeKey: query.route,
    modelKey: query.model,
    machineId: query.machine,
    accountRef: query.account,
    source: query.source,
    supportsReasoning:
      query.supportsReasoning === undefined
        ? undefined
        : query.supportsReasoning === 'true',
    limit: query.limit,
    startingAfter: query.starting_after,
  }
}

function catalogPage<T, U>(
  rows: T[],
  query: CatalogListQuery,
  serialize: (row: T) => U
) {
  const limit = query.limit ?? 100
  return {
    items: rows.slice(0, limit).map(serialize),
    hasMore: rows.length > limit,
  }
}

export async function listProviderModels(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenant = await requireTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const rows = await repository.listProviderModelsFiltered(
    toRepositoryFilters(query)
  )
  return {
    data: catalogPage(rows, query, (row) =>
      aiProviderModelSchema.parse({
        ...row,
        object: 'projects.ai-provider-model',
        firstSeenAt: row.firstSeenAt === null ? null : Number(row.firstSeenAt),
        lastSeenAt: row.lastSeenAt === null ? null : Number(row.lastSeenAt),
        lastVerifiedAt:
          row.lastVerifiedAt === null ? null : Number(row.lastVerifiedAt),
        createdAt: Number(row.createdAt),
        updatedAt: Number(row.updatedAt),
      })
    ),
    error: null,
  }
}

async function requireTenant(organizationId: string) {
  return resolveEnabledTenant(organizationId)
}

// Filtered catalogue reads. Bounded (default 100, max 200) and
// database-first; the compiled fallback only covers unfiltered legacy list
// reads, never filtered queries.

export async function listOrganizations(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listOrganizationsFiltered(
    toRepositoryFilters(query)
  )
  return {
    data: catalogPage(rows, query, (row) => serializeAiOrganization(row)),
    error: null,
  }
}

export async function listHarnessModels(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listHarnessModelsFiltered(
    toRepositoryFilters(query)
  )
  return {
    data: catalogPage(rows, query, (row) => serializeAiHarnessModel(row)),
    error: null,
  }
}

export async function listObservations(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listObservationsFiltered({
    ...toRepositoryFilters(query),
    tenantId: tenantResolution.data.id,
  })
  return {
    data: catalogPage(rows, query, (row) => serializeAiModelObservation(row)),
    error: null,
  }
}

export async function listDiscoveredModels(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const filters = toRepositoryFilters(query)
  const rows = await repository.listDiscoveredHarnessModelsFiltered({
    ...filters,
    ...(filters.harnessKey
      ? { harnessKey: canonicalCatalogHarnessKey(filters.harnessKey) }
      : {}),
    tenantId: tenantResolution.data.id,
  })
  return {
    data: catalogPage(rows, query, serializeAiDiscoveredHarnessModel),
    error: null,
  }
}

export async function recordDiscoveredModels(
  organizationId: string,
  input: RecordDiscoveredHarnessModelsInput
): Promise<ServiceResult<RecordDiscoveredHarnessModelsResult>> {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const now = nowUnixSeconds()
  const discoveredAt = input.discoveredAt ?? now
  if (discoveredAt > now + 60) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Discovery timestamp is in the future.',
      }),
    }
  }
  const machine = await repository.findMachineForTenant(
    tenantId,
    input.machineId
  )
  if (!machine) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Machine not found.',
      }),
    }
  }
  const harnessKey = canonicalCatalogHarnessKey(input.harnessKey)
  const mode = input.mode ?? 'snapshot'
  const deduped = new Map<string, DiscoveredModelSource>()
  for (const entry of input.models) {
    const raw = entry.rawModelIdentifier.trim()
    const source: DiscoveredModelSource = entry.source ?? 'probe'
    const existing = deduped.get(raw)
    if (
      !existing ||
      DISCOVERED_SOURCE_PRECEDENCE[source] >
        DISCOVERED_SOURCE_PRECEDENCE[existing]
    ) {
      deduped.set(raw, source)
    }
  }

  const harnessVersion = input.harnessVersion ?? null
  const loginFingerprint = input.loginFingerprint ?? null
  const configLocation = input.configLocation ?? null
  const nowDb = toDbUnixSeconds(now)
  const seenDb = toDbUnixSeconds(discoveredAt)

  const { rows, markedMissing, observationsCreatedOrUpdated } =
    await repository.withCatalogTransaction(async () => {
      const savedRows = []
      let observations = 0
      for (const [rawModelIdentifier, source] of deduped) {
        const resolved = await resolveCatalogModel({
          tenantId,
          rawModelIdentifier,
          harnessKey,
          routeKey: null,
          recordObservation: true,
        })
        if (!resolved.canonicalModelKey && resolved.observationId) {
          observations += 1
        }
        const saved = await repository.upsertDiscoveredHarnessModel({
          id: generateId('aiDiscoveredHarnessModel'),
          tenantId,
          machineId: input.machineId,
          harnessKey,
          accountRef: input.accountRef,
          rawModelIdentifier,
          canonicalModelKey: resolved.canonicalModelKey,
          observationId: resolved.observationId,
          source,
          harnessVersion,
          loginFingerprint,
          configLocation,
          firstSeenAt: seenDb,
          lastSeenAt: seenDb,
          createdAt: nowDb,
          updatedAt: nowDb,
        })
        savedRows.push(saved)
      }
      const missingCount =
        mode === 'snapshot' && deduped.size > 0
          ? await repository.markMissingDiscoveredHarnessModels({
              tenantId,
              machineId: input.machineId,
              harnessKey,
              accountRef: input.accountRef,
              activeRawModelIdentifiers: [...deduped.keys()],
              harnessVersion,
              loginFingerprint,
              now: nowDb,
            })
          : 0
      return {
        rows: savedRows,
        markedMissing: missingCount,
        observationsCreatedOrUpdated: observations,
      }
    })

  return {
    data: recordDiscoveredHarnessModelsResultSchema.parse({
      object: 'projects.ai-discovered-harness-models-sync',
      machineId: input.machineId,
      harnessKey,
      accountRef: input.accountRef,
      recorded: rows.length,
      markedMissing,
      observationsCreatedOrUpdated,
      items: rows.map(serializeAiDiscoveredHarnessModel),
    }),
    error: null,
  }
}

export async function queryModels(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listModelsFiltered(toRepositoryFilters(query))
  return { data: catalogPage(rows, query, serializeAiModel), error: null }
}

export async function queryHarnesses(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listHarnessesFiltered(
    toRepositoryFilters(query)
  )
  return { data: catalogPage(rows, query, serializeAiHarness), error: null }
}

export async function queryProviders(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listProvidersFiltered(
    toRepositoryFilters(query)
  )
  return { data: catalogPage(rows, query, serializeAiProvider), error: null }
}

export async function queryRoutes(
  organizationId: string,
  query: CatalogListQuery
) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listRoutesFiltered(toRepositoryFilters(query))
  return { data: catalogPage(rows, query, serializeAiRoute), error: null }
}

const catalogNotFound = () => getError('projects/ai-catalog-entry-not-found')

export async function resolveCatalogLabels(dimension: string, keys: string[]) {
  return repository.resolveCatalogLabels(dimension, [...new Set(keys)])
}

export async function getCatalogUsage(
  organizationId: string,
  kind: AiCatalogUsageKind,
  key: string
) {
  const tenant = await requireTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const to = nowUnixSeconds(),
    from = to - 30 * 86400
  const usage = await repository.getCatalogUsage(
    tenant.data.id,
    kind,
    key,
    BigInt(from),
    BigInt(to)
  )
  return {
    data: aiCatalogUsageSummarySchema.parse({
      object: 'projects.ai-catalog-usage-summary',
      from,
      to,
      ...usage,
    }),
    error: null,
  }
}

export async function reconcileObservation(
  organizationId: string,
  id: string,
  body: AiObservationResolutionInput
) {
  const tenant = await requireTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await repository.reconcileObservation({
    ...body,
    tenantId: tenant.data.id,
    id,
    now: BigInt(nowUnixSeconds()),
  })
  return row
    ? { data: serializeAiModelObservation(row), error: null }
    : { data: null, error: catalogNotFound() }
}

export async function getRuntimeOptions(
  organizationId: string,
  query: { harness: string; model: string; route?: string }
) {
  const tenant = await requireTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const profile = await repository.findRuntimeProfiles(
    query.harness,
    query.model,
    query.route ?? null
  )
  return {
    data: aiRuntimeOptionsResolutionSchema.parse({
      harness: query.harness,
      model: query.model,
      route: query.route ?? null,
      ...profile,
    }),
    error: null,
  }
}

// Database-backed route membership for execution validation. The compiled
// catalogue stays frozen as a historical fallback; the registry decides.
export async function isKnownHarnessRoute(
  harnessKey: string,
  routeKey: string
): Promise<boolean | null> {
  try {
    const row = await repository.findHarnessRoute(harnessKey, routeKey)
    return row !== null
  } catch (error) {
    getLogger('ai-catalog').warn(
      { err: error },
      'ai_catalog_route_validation_unavailable'
    )
    return null
  }
}

export async function getProvider(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = (await repository.findProvider(key)) ?? projectCodeProvider(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiProvider(row), error: null }
}

export async function getModel(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = (await repository.findModel(key)) ?? projectCodeModel(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiModel(row), error: null }
}

export async function getHarness(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = (await repository.findHarness(key)) ?? projectCodeHarness(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiHarness(row), error: null }
}

export async function getRoute(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = (await repository.findRoute(key)) ?? projectCodeRoute(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiRoute(row), error: null }
}

export async function getHarnessModel(organizationId: string, id: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findHarnessModelById(id)
  if (!row) return { data: null, error: catalogNotFound() }
  return {
    data: serializeAiHarnessModel(row),
    error: null,
  }
}

export async function getOrganization(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findOrganization(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return {
    data: serializeAiOrganization(row),
    error: null,
  }
}
