import { Prisma } from '../../db/generated/prisma/client.js'
import type {
  AiCatalogDeprecation,
  AiCatalogDeveloperDetail,
  AiCatalogDeveloperSummary,
  AiCatalogFamilyDetail,
  AiCatalogFamilySummary,
  AiCatalogFamilyUpdateInput,
  AiCatalogFamilyUpdateResult,
  AiCatalogFieldChange,
  AiCatalogModelUpdateInput,
  AiCatalogModelUpdateResult,
  AiCatalogSearchList,
  AiCatalogSyncRun,
  AiCatalogSyncStatus,
  AiHarness,
  AiHarnessRoute,
  AiModel,
  AiModelPrice,
  AiObservationLookupResult,
  AiProvider,
  AiRoute,
  ResolvedAiAttribution,
} from '@876/projects/contracts'
import {
  aiCatalogDeveloperDetailSchema,
  aiCatalogDeveloperSummarySchema,
  aiCatalogFamilyDetailSchema,
  aiCatalogFamilySummarySchema,
  aiCatalogFamilyUpdateResultSchema,
  aiCatalogModelUpdateResultSchema,
  aiCatalogSearchListSchema,
  aiCatalogSyncStatusSchema,
  aiObservationLookupResultSchema,
} from '@876/projects/contracts'
import { parseCatalogQuery } from '@876/projects/ai-catalog/search-query'
import type { ServiceResult } from '../../http/result.js'
import {
  type AiObservationResolutionInput,
  type AiCatalogUsageKind,
  aiCatalogUsageSummarySchema,
} from '@876/projects/ai-runtime'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import * as repository from './ai-catalog.repository.js'
import type {
  AiHarnessRouteRow,
  AiHarnessRow,
  AiModelRow,
  AiProviderRow,
  AiRouteRow,
  CatalogSearchModelRow,
} from './ai-catalog.serializers.js'
import {
  serializeAiAttribution,
  serializeAiCatalogDeprecation,
  serializeAiCatalogSourceStatus,
  serializeAiCatalogSyncRun,
  serializeAiHarness,
  serializeAiHarnessModel,
  serializeAiHarnessRoute,
  serializeAiModel,
  serializeAiModelObservation,
  serializeAiModelPrice,
  serializeAiOrganization,
  serializeAiProvider,
  serializeAiProviderModel,
  serializeAiRoute,
  serializeCatalogSearchResult,
} from './ai-catalog.serializers.js'
import {
  decodeCatalogSearchCursor,
  encodeCatalogSearchCursor,
  type CatalogFamiliesQuery,
  type CatalogListQuery,
  type CatalogSearchQuery,
  type PlatformSyncRunsQuery,
  type ResolveAttributionBody,
} from './ai-catalog.schemas.js'
import {
  HUGGINGFACE_SOURCE_KEY,
  lookupHuggingFaceModel,
} from './ai-catalog.discovery.js'
import { recordHuggingFaceExternalRef } from './ai-catalog.enrichment.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { getError } from '../../http/errors.js'
import { aiRuntimeOptionsResolutionSchema } from '@876/projects/ai-runtime'

export async function listProviders(
  organizationId: string
): Promise<ServiceResult<AiProvider[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listProviders()
  return {
    data: rows.map(serializeAiProvider),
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
    data: rows.map(serializeAiHarness),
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
    data: rows.map(serializeAiModel),
    error: null,
  }
}

/** `listModels` without the columns a name does not need. */
export async function listModelNames(organizationId: string) {
  const [tenantResolution, rows] = await Promise.all([
    resolveEnabledTenant(organizationId),
    repository.listModelNames(),
  ])
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  return { data: rows, error: null }
}

export async function listRoutes(
  organizationId: string
): Promise<ServiceResult<AiRoute[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listRoutes()
  return {
    data: rows.map(serializeAiRoute),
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
    data: rows.map(serializeAiHarnessRoute),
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
    ? await repository.findHarness(body.harnessKey)
    : null
  const model: AiModelRow | null = body.modelKey
    ? await repository.findModel(body.modelKey, {
        tenantId: tenantResolution.data.id,
      })
    : null
  const route: AiRouteRow | null = body.routeKey
    ? await repository.findRoute(body.routeKey)
    : null
  const harnessRoute: AiHarnessRouteRow | null =
    body.harnessKey && body.routeKey
      ? await repository.findHarnessRoute(
          harness?.key ?? body.harnessKey,
          body.routeKey
        )
      : null
  // Model creator wins over inference gateway; native harness routes supply
  // the provider when an observed model has not entered the catalog yet.
  const providerKey =
    model?.providerKey ??
    route?.gatewayProviderKey ??
    harnessRoute?.providerKey ??
    null
  const provider: AiProviderRow | null = providerKey
    ? await repository.findProvider(providerKey)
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
    data: catalogPage(rows, query, serializeAiProviderModel),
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
  const filters = toRepositoryFilters(query)
  if (filters.modelKey) {
    const resolved = await repository.findModel(filters.modelKey, {
      tenantId: tenantResolution.data.id,
    })
    if (resolved) filters.modelKey = resolved.key
  }
  const rows = await repository.listHarnessModelsFiltered(filters)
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
  const resolvedKey =
    kind === 'model'
      ? ((await repository.findModel(key, { tenantId: tenant.data.id }))?.key ??
        key)
      : key
  const to = nowUnixSeconds(),
    from = to - 30 * 86400
  const usage = await repository.getCatalogUsage(
    tenant.data.id,
    kind,
    resolvedKey,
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
  const result = await repository.reconcileObservation({
    ...body,
    tenantId: tenant.data.id,
    id,
    now: BigInt(nowUnixSeconds()),
  })
  return result
    ? {
        data: serializeAiModelObservation(result.observation, {
          executionsUpdated: result.executionsUpdated,
        }),
        error: null,
      }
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

// Database-backed route membership for execution validation. Unknown harnesses
// or routes always pass (return null); a known harness + known route without a
// harness-route link returns false.
export async function isKnownHarnessRoute(
  harnessKey: string,
  routeKey: string
): Promise<boolean | null> {
  try {
    const [harness, route] = await Promise.all([
      repository.findHarness(harnessKey),
      repository.findRoute(routeKey),
    ])
    if (!harness || !route) return null
    const row = await repository.findHarnessRoute(harness.key, route.key)
    return row !== null
  } catch (error) {
    getLogger('ai-catalog').warn(
      { err: error },
      'ai_catalog_route_validation_unavailable'
    )
    return null
  }
}

export type CatalogLookupIndex = {
  models: Map<string, { key: string; providerKey: string }>
  harnesses: Set<string>
  routes: Map<string, { key: string; gatewayProviderKey: string | null }>
}

export async function loadCatalogLookupIndex(): Promise<CatalogLookupIndex> {
  const [models, harnesses, routes] = await Promise.all([
    repository.listModels(),
    repository.listHarnesses(),
    repository.listRoutes(),
  ])
  return {
    models: new Map(
      models.map((row) => [
        row.key,
        { key: row.key, providerKey: row.providerKey },
      ])
    ),
    harnesses: new Set(harnesses.map((row) => row.key)),
    routes: new Map(
      routes.map((row) => [
        row.key,
        { key: row.key, gatewayProviderKey: row.gatewayProviderKey },
      ])
    ),
  }
}

export async function getProvider(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findProvider(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiProvider(row), error: null }
}

export async function getModel(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findModel(key, {
    tenantId: tenantResolution.data.id,
  })
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiModel(row), error: null }
}

export async function getHarness(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findHarness(key)
  if (!row) return { data: null, error: catalogNotFound() }
  return { data: serializeAiHarness(row), error: null }
}

export async function getRoute(organizationId: string, key: string) {
  const tenantResolution = await requireTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const row = await repository.findRoute(key)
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

function toReleasedSeconds(
  value: bigint | number | null | undefined
): number | null {
  if (value === null || value === undefined) return null
  return Number(value)
}

export function compareCatalogSearchRows(
  a: CatalogSearchModelRow,
  b: CatalogSearchModelRow
): number {
  if (a.deprecated !== b.deprecated) return a.deprecated ? 1 : -1
  if (a.usage30d !== b.usage30d) return b.usage30d - a.usage30d
  if (a.installed !== b.installed) return a.installed ? -1 : 1
  if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank
  const aRel = toReleasedSeconds(a.releasedAt)
  const bRel = toReleasedSeconds(b.releasedAt)
  if (aRel !== bRel) {
    if (aRel === null) return 1
    if (bRel === null) return -1
    return bRel - aRel
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
}

export async function searchCatalog(
  organizationId: string,
  query: CatalogSearchQuery
): Promise<ServiceResult<AiCatalogSearchList>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const cursor = query.starting_after
    ? decodeCatalogSearchCursor(query.starting_after)
    : null
  if (query.starting_after && cursor === null) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'starting_after',
        message:
          'Invalid starting_after: must be a valid catalog search cursor.',
      }),
    }
  }

  const parsed = parseCatalogQuery(query.q ?? '')
  const limit = query.limit ?? 20
  const since30d = BigInt(nowUnixSeconds() - 30 * 86400)

  const rows = await repository.searchCatalogModels({
    tenantId: tenant.data.id,
    since30d,
    terms: parsed.terms,
    normalized: parsed.normalized,
    developer: query.developer,
    family: query.family,
    capabilities: query.capability,
    lifecycle: query.lifecycle,
    harness: query.harness,
    limit,
    cursor,
  })

  const ordered = [...rows].sort(compareCatalogSearchRows)
  const hasMore = ordered.length > limit
  const pageRows = ordered.slice(0, limit)
  const lastRow = pageRows.at(-1)
  const nextCursor =
    hasMore && lastRow
      ? encodeCatalogSearchCursor({
          deprecated: lastRow.deprecated,
          usage30d: lastRow.usage30d,
          installed: lastRow.installed,
          matchRank: lastRow.matchRank,
          releasedAt: toReleasedSeconds(lastRow.releasedAt),
          key: lastRow.key,
        })
      : null

  return {
    data: aiCatalogSearchListSchema.parse({
      object: 'list',
      data: pageRows.map(serializeCatalogSearchResult),
      has_more: hasMore,
      next_cursor: nextCursor,
      effort: parsed.effort,
    }),
    error: null,
  }
}

function serializeFamilySummary(
  row: repository.CatalogFamilySummaryRow
): AiCatalogFamilySummary {
  return aiCatalogFamilySummarySchema.parse({
    key: row.key,
    name: row.name,
    developerOrgKey: row.developerOrgKey,
    parentKey: row.parentKey,
    modelCount: row.modelCount,
    childCount: row.childCount,
  })
}

export async function listFamilies(
  organizationId: string,
  query: CatalogFamiliesQuery
): Promise<ServiceResult<AiCatalogFamilySummary[]>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const rows = await repository.listModelFamilies({
    developer: query.developer,
    parent: query.parent,
  })
  return {
    data: rows.map(serializeFamilySummary),
    error: null,
  }
}

export async function getFamily(
  organizationId: string,
  key: string
): Promise<ServiceResult<AiCatalogFamilyDetail>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const detail = await repository.findModelFamilyDetail(key)
  if (!detail) return { data: null, error: catalogNotFound() }

  const since30d = BigInt(nowUnixSeconds() - 30 * 86400)
  const modelRows = await repository.searchCatalogModels({
    tenantId: tenant.data.id,
    since30d,
    terms: [],
    normalized: '',
    family: key,
    limit: 100,
    cursor: null,
  })
  const orderedModels = [...modelRows]
    .sort(compareCatalogSearchRows)
    .slice(0, 100)
    .map(serializeCatalogSearchResult)

  return {
    data: aiCatalogFamilyDetailSchema.parse({
      object: 'projects.ai-model-family-detail',
      family: {
        ...serializeFamilySummary(detail.family),
        sourceKey: detail.family.sourceKey,
      },
      path: detail.path,
      children: detail.children.map(serializeFamilySummary),
      models: orderedModels,
    }),
    error: null,
  }
}

export async function listDevelopers(
  organizationId: string
): Promise<ServiceResult<AiCatalogDeveloperSummary[]>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const since30d = BigInt(nowUnixSeconds() - 30 * 86400)
  const rows = await repository.listDevelopers(tenant.data.id, since30d)
  const ordered = [...rows].sort((a, b) => {
    if (a.usage30d !== b.usage30d) return b.usage30d - a.usage30d
    const byName = a.name.localeCompare(b.name)
    if (byName !== 0) return byName
    return a.key.localeCompare(b.key)
  })
  return {
    data: ordered.map((row) =>
      aiCatalogDeveloperSummarySchema.parse({
        key: row.key,
        name: row.name,
        logoKey: row.logoKey,
        modelCount: row.modelCount,
        familyCount: row.familyCount,
      })
    ),
    error: null,
  }
}

function parseDecimalOrNull(
  value: { toString(): string } | string | null | undefined
): Prisma.Decimal | null {
  if (value === null || value === undefined) return null
  try {
    return new Prisma.Decimal(
      typeof value === 'string' ? value : value.toString()
    )
  } catch {
    return null
  }
}

export async function listModelPrices(
  organizationId: string,
  key: string
): Promise<ServiceResult<AiModelPrice[]>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const model = await repository.findModel(key, { tenantId: tenant.data.id })
  if (!model) return { data: null, error: catalogNotFound() }

  const rows = await repository.listOpenModelRoutePricing(model.key)
  return { data: orderModelPrices(model.providerKey, rows), error: null }
}

/** Prices for many models in one request; unknown keys are omitted. */
export async function listModelPricesBatch(
  organizationId: string,
  keys: readonly string[]
): Promise<ServiceResult<Record<string, AiModelPrice[]>>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const requested = [...new Set(keys)]
  const found = await Promise.all(
    requested.map(async (key) => ({
      key,
      model: await repository.findModel(key, { tenantId: tenant.data.id }),
    }))
  )
  const models = found.flatMap(({ key, model }) =>
    model ? [{ key, model }] : []
  )
  const rows = await repository.listOpenModelRoutePricingMany([
    ...new Set(models.map(({ model }) => model.key)),
  ])
  const prices: Record<string, AiModelPrice[]> = {}
  for (const { key, model } of models)
    prices[key] = orderModelPrices(
      model.providerKey,
      rows.filter((row) => row.modelKey === model.key)
    )
  return { data: prices, error: null }
}

function orderModelPrices(
  providerKey: string,
  rows: Awaited<ReturnType<typeof repository.listOpenModelRoutePricing>>
): AiModelPrice[] {
  const directRouteKey = `direct:${providerKey}`

  // Deduplicate to the latest open row per (routeKey, serviceTier) just in case.
  const deduped = new Map<string, (typeof rows)[number]>()
  for (const row of rows) {
    const idKey = `${row.routeKey}\u0000${row.serviceTier ?? ''}`
    if (!deduped.has(idKey)) deduped.set(idKey, row)
  }

  // Group by routeKey; order the developer's direct route first, then remaining
  // routes by their lowest input price (using exact Decimal comparison).
  const routeGroups = new Map<string, (typeof rows)[number][]>()
  for (const row of deduped.values()) {
    const list = routeGroups.get(row.routeKey) ?? []
    list.push(row)
    routeGroups.set(row.routeKey, list)
  }

  const sortRowsInRoute = (
    a: (typeof rows)[number],
    b: (typeof rows)[number]
  ): number => {
    const aIsStandard = a.serviceTier === null ? 0 : 1
    const bIsStandard = b.serviceTier === null ? 0 : 1
    if (aIsStandard !== bIsStandard) return aIsStandard - bIsStandard
    const aTier = a.serviceTier ?? ''
    const bTier = b.serviceTier ?? ''
    if (aTier !== bTier) return aTier.localeCompare(bTier)
    const aPrice = parseDecimalOrNull(a.inputPerMillion)
    const bPrice = parseDecimalOrNull(b.inputPerMillion)
    if (aPrice && bPrice) return aPrice.comparedTo(bPrice)
    if (aPrice) return -1
    if (bPrice) return 1
    return 0
  }

  const groupMinInput = (
    group: (typeof rows)[number][]
  ): Prisma.Decimal | null => {
    let min: Prisma.Decimal | null = null
    for (const row of group) {
      if (row.serviceTier === null) {
        const standard = parseDecimalOrNull(row.inputPerMillion)
        if (standard) return standard
      }
      const price = parseDecimalOrNull(row.inputPerMillion)
      if (price && (!min || price.comparedTo(min) < 0)) {
        min = price
      }
    }
    return min
  }

  const sortedGroups = [...routeGroups.entries()]
    .map(([routeKey, group]) => ({
      routeKey,
      isDirect: routeKey === directRouteKey,
      minInput: groupMinInput(group),
      rows: [...group].sort(sortRowsInRoute),
    }))
    .sort((a, b) => {
      if (a.isDirect !== b.isDirect) return a.isDirect ? -1 : 1
      if (a.minInput && b.minInput) {
        const cmp = a.minInput.comparedTo(b.minInput)
        if (cmp !== 0) return cmp
      } else if (a.minInput) {
        return -1
      } else if (b.minInput) {
        return 1
      }
      return a.routeKey.localeCompare(b.routeKey)
    })

  return sortedGroups.flatMap((group) =>
    group.rows.map((row) => serializeAiModelPrice(row))
  )
}

export async function getDeveloper(
  organizationId: string,
  key: string
): Promise<ServiceResult<AiCatalogDeveloperDetail>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const org = await repository.findOrganization(key)
  if (!org) return { data: null, error: catalogNotFound() }

  const [families, providers] = await Promise.all([
    repository.listModelFamilies({ developer: key }),
    repository.listProvidersByOrganization(key),
  ])

  const familyKeys = new Set(families.map((family) => family.key))
  const childrenByParent = new Map<string, AiCatalogFamilySummary[]>()
  const topLevel: repository.CatalogFamilySummaryRow[] = []

  for (const family of families) {
    if (family.parentKey && familyKeys.has(family.parentKey)) {
      const bucket = childrenByParent.get(family.parentKey) ?? []
      bucket.push(serializeFamilySummary(family))
      childrenByParent.set(family.parentKey, bucket)
    } else {
      topLevel.push(family)
    }
  }

  return {
    data: aiCatalogDeveloperDetailSchema.parse({
      object: 'projects.ai-developer-detail',
      developer: serializeAiOrganization(org),
      families: topLevel.map((family) => ({
        ...serializeFamilySummary(family),
        children: childrenByParent.get(family.key) ?? [],
      })),
      providers: providers.map(serializeAiProvider),
    }),
    error: null,
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function resolveSuggestedModelKeyFromHuggingFace(
  tenantId: string,
  repo: string,
  baseModels: readonly string[]
): Promise<string | null> {
  const candidates = [repo, ...baseModels]
  for (const candidate of candidates) {
    const ref = await repository.findExternalRefRecord(
      HUGGINGFACE_SOURCE_KEY,
      candidate
    )
    if (ref) return ref.entityKey

    const exact = await repository.findModelRow(candidate)
    if (exact) return exact.key

    const slash = candidate.indexOf('/')
    if (slash > 0 && slash < candidate.length - 1) {
      const org = candidate.slice(0, slash).toLowerCase()
      const bare = candidate.slice(slash + 1).toLowerCase()
      const byBare = await repository.findModelRow(bare)
      if (byBare) {
        const owner = (
          byBare.developerOrgKey ?? byBare.providerKey
        )?.toLowerCase()
        if (owner === org) return byBare.key
      }
    }
  }

  const queryTarget = baseModels[0] ?? repo
  const bareQuery = queryTarget.includes('/')
    ? queryTarget.slice(queryTarget.indexOf('/') + 1)
    : queryTarget
  const parsed = parseCatalogQuery(bareQuery)
  if (parsed.terms.length === 0) return null
  const since30d = BigInt(nowUnixSeconds() - 30 * 86400)
  const matches = await repository.searchCatalogModels({
    tenantId,
    since30d,
    terms: parsed.terms,
    normalized: parsed.normalized,
    limit: 1,
    cursor: null,
  })
  return matches[0]?.key ?? null
}

export async function lookupObservation(
  organizationId: string,
  id: string,
  options?: { fetcher?: typeof fetch }
): Promise<ServiceResult<AiObservationLookupResult>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const observation = await repository.findObservationForTenant(
    tenant.data.id,
    id
  )
  if (!observation) return { data: null, error: catalogNotFound() }

  const lookup = await lookupHuggingFaceModel(
    observation.rawModelIdentifier,
    options?.fetcher
  )
  if (!lookup.found || !lookup.repo) {
    return {
      data: aiObservationLookupResultSchema.parse({
        object: 'projects.ai-observation-lookup',
        found: false,
        author: null,
        license: null,
        baseModels: [],
        suggestedModelKey: null,
      }),
      error: null,
    }
  }

  const suggestedModelKey = await resolveSuggestedModelKeyFromHuggingFace(
    tenant.data.id,
    lookup.repo,
    lookup.baseModels
  )
  const now = BigInt(nowUnixSeconds())

  if (suggestedModelKey) {
    try {
      await recordHuggingFaceExternalRef({
        modelKey: suggestedModelKey,
        repo: lookup.repo,
        now,
      })
    } catch (error) {
      getLogger('ai-catalog').warn(
        { err: error, modelKey: suggestedModelKey, repo: lookup.repo },
        'ai_catalog_hf_lookup_external_ref_skipped'
      )
    }
  }

  return {
    data: aiObservationLookupResultSchema.parse({
      object: 'projects.ai-observation-lookup',
      found: true,
      author: lookup.author,
      license: lookup.license,
      baseModels: lookup.baseModels,
      suggestedModelKey,
    }),
    error: null,
  }
}

export async function getSyncStatus(
  organizationId: string
): Promise<ServiceResult<AiCatalogSyncStatus>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const [sources, runs] = await Promise.all([
    repository.listCatalogSourcesOrdered(),
    repository.listCatalogSyncRuns({ limit: 20 }),
  ])

  return {
    data: aiCatalogSyncStatusSchema.parse({
      object: 'projects.ai-catalog-sync-status',
      sources: sources.map(serializeAiCatalogSourceStatus),
      runs: runs.map(serializeAiCatalogSyncRun),
    }),
    error: null,
  }
}

export async function listDeprecations(
  organizationId: string
): Promise<ServiceResult<AiCatalogDeprecation[]>> {
  const tenant = await requireTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const now = nowUnixSeconds()
  const since30d = BigInt(now - 30 * 86400)
  const within30d = BigInt(now + 30 * 86400)
  const rows = await repository.listOrganizationDeprecations(
    tenant.data.id,
    since30d,
    within30d
  )
  return {
    data: rows.map(serializeAiCatalogDeprecation),
    error: null,
  }
}

const MAX_FAMILY_CYCLE_DEPTH = 10

export async function updatePlatformFamily(
  key: string,
  input: AiCatalogFamilyUpdateInput
): Promise<ServiceResult<AiCatalogFamilyUpdateResult>> {
  if (input.name === undefined && input.parentKey === undefined) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Provide at least one field to update (name or parentKey).',
      }),
    }
  }

  const existing = await repository.findModelFamilyByKey(key)
  if (!existing) return { data: null, error: catalogNotFound() }

  const nextParentKey =
    input.parentKey !== undefined ? input.parentKey : existing.parentKey
  if (input.parentKey !== undefined && input.parentKey !== null) {
    if (input.parentKey === key) {
      return { data: null, error: getError('projects/ai-family-cycle') }
    }
    const allFamilies = await repository.findAllModelFamilies()
    const byKey = new Map(allFamilies.map((row) => [row.key, row]))
    const parentRow = byKey.get(input.parentKey)
    if (!parentRow) {
      return { data: null, error: catalogNotFound() }
    }
    if (
      existing.developerOrgKey &&
      parentRow.developerOrgKey &&
      existing.developerOrgKey !== parentRow.developerOrgKey
    ) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'parentKey',
          message: 'Parent family must belong to the same developer.',
        }),
      }
    }

    const visited = new Set<string>([key])
    let current: string | null = input.parentKey
    let depth = 0
    while (current !== null) {
      if (visited.has(current) || depth >= MAX_FAMILY_CYCLE_DEPTH) {
        return { data: null, error: getError('projects/ai-family-cycle') }
      }
      visited.add(current)
      current = byKey.get(current)?.parentKey ?? null
      depth += 1
    }
  }

  const now = BigInt(nowUnixSeconds())
  const nextName = input.name ?? existing.name
  const updated = await repository.updateModelFamilyByKey(key, {
    name: nextName,
    developerOrgKey: existing.developerOrgKey,
    parentKey: nextParentKey,
    sourceKey: 'manual',
    updatedAt: now,
  })

  const changes: AiCatalogFieldChange[] = []
  if (input.name !== undefined && existing.name !== updated.name) {
    changes.push({ field: 'name', before: existing.name, after: updated.name })
  }
  if (
    input.parentKey !== undefined &&
    existing.parentKey !== updated.parentKey
  ) {
    changes.push({
      field: 'parentKey',
      before: existing.parentKey,
      after: updated.parentKey,
    })
  }
  if (existing.sourceKey !== updated.sourceKey) {
    changes.push({
      field: 'sourceKey',
      before: existing.sourceKey,
      after: updated.sourceKey,
    })
  }

  return {
    data: aiCatalogFamilyUpdateResultSchema.parse({
      object: 'projects.ai-model-family',
      key: updated.key,
      name: updated.name,
      developerOrgKey: updated.developerOrgKey,
      parentKey: updated.parentKey,
      sourceKey: updated.sourceKey,
      updatedAt: fromDbUnixSeconds(updated.updatedAt),
      changes,
    }),
    error: null,
  }
}

export async function updatePlatformModel(
  key: string,
  input: AiCatalogModelUpdateInput
): Promise<ServiceResult<AiCatalogModelUpdateResult>> {
  if (
    input.name === undefined &&
    input.description === undefined &&
    input.lifecycle === undefined &&
    input.deprecatedAt === undefined &&
    input.replacementModelKey === undefined
  ) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Provide at least one model field to update.',
      }),
    }
  }

  const existing = await repository.findModel(key)
  if (!existing) return { data: null, error: catalogNotFound() }

  if (
    input.replacementModelKey !== undefined &&
    input.replacementModelKey !== null
  ) {
    if (input.replacementModelKey === key) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'replacementModelKey',
          message: 'A model cannot replace itself.',
        }),
      }
    }
    const replacement = await repository.findModelRow(input.replacementModelKey)
    if (!replacement) {
      return { data: null, error: catalogNotFound() }
    }
  }

  const existingMeta: Record<string, unknown> = isPlainRecord(existing.metadata)
    ? { ...existing.metadata }
    : {}
  const existingOverrides: Record<string, unknown> = isPlainRecord(
    existingMeta['manualOverrides']
  )
    ? { ...existingMeta['manualOverrides'] }
    : {}

  const patch: {
    name?: string
    description?: string | null
    lifecycle?: string
    deprecatedAt?: bigint | null
  } = {}
  const changes: AiCatalogFieldChange[] = []

  if (input.name !== undefined) {
    patch.name = input.name
    existingOverrides['name'] = input.name
    if (existing.name !== input.name) {
      changes.push({ field: 'name', before: existing.name, after: input.name })
    }
  }
  if (input.description !== undefined) {
    patch.description = input.description
    existingOverrides['description'] = input.description
    if ((existing.description ?? null) !== input.description) {
      changes.push({
        field: 'description',
        before: existing.description ?? null,
        after: input.description,
      })
    }
  }
  if (input.lifecycle !== undefined) {
    patch.lifecycle = input.lifecycle
    existingOverrides['lifecycle'] = input.lifecycle
    if ((existing.lifecycle ?? null) !== input.lifecycle) {
      changes.push({
        field: 'lifecycle',
        before: existing.lifecycle ?? null,
        after: input.lifecycle,
      })
    }
  }
  if (input.deprecatedAt !== undefined) {
    patch.deprecatedAt =
      input.deprecatedAt === null ? null : BigInt(input.deprecatedAt)
    existingOverrides['deprecatedAt'] = input.deprecatedAt
    const prevDeprecated =
      existing.deprecatedAt == null
        ? null
        : fromDbUnixSeconds(existing.deprecatedAt)
    if (prevDeprecated !== input.deprecatedAt) {
      changes.push({
        field: 'deprecatedAt',
        before: prevDeprecated,
        after: input.deprecatedAt,
      })
    }
  }
  if (input.replacementModelKey !== undefined) {
    const prevReplacement =
      typeof existingMeta['replacementModelKey'] === 'string'
        ? existingMeta['replacementModelKey']
        : null
    existingMeta['replacementModelKey'] = input.replacementModelKey
    existingOverrides['replacementModelKey'] = input.replacementModelKey
    if (prevReplacement !== input.replacementModelKey) {
      changes.push({
        field: 'replacementModelKey',
        before: prevReplacement,
        after: input.replacementModelKey,
      })
    }
  }

  existingMeta['manualOverrides'] = existingOverrides
  const now = BigInt(nowUnixSeconds())
  const updated = await repository.updateModelManualFields(existing.key, {
    ...patch,
    metadata: existingMeta as Prisma.InputJsonValue,
    updatedAt: now,
  })

  return {
    data: aiCatalogModelUpdateResultSchema.parse({
      object: 'projects.ai-model-update',
      model: serializeAiModel(updated),
      changes,
    }),
    error: null,
  }
}

export async function listPlatformSyncRuns(
  query: PlatformSyncRunsQuery
): Promise<ServiceResult<{ items: AiCatalogSyncRun[]; hasMore: boolean }>> {
  const limit = query.limit ?? 20
  const rows = await repository.listCatalogSyncRuns({
    sourceKey: query.source,
    limit: limit + 1,
  })
  return {
    data: {
      items: rows.slice(0, limit).map(serializeAiCatalogSyncRun),
      hasMore: rows.length > limit,
    },
    error: null,
  }
}

/** Resolve ancestor keys for execution-policy lookups. */
export function findModelFamilyAncestors(
  ...input: Parameters<typeof repository.findModelFamilyAncestors>
) {
  return repository.findModelFamilyAncestors(...input)
}
