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
} from './ai-catalog.serializers.js'
import {
  serializeAiAttribution,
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
    ? await repository.findModel(body.modelKey)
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
  const result = await repository.reconcileObservation({
    ...body,
    tenantId: tenant.data.id,
    id,
    now: BigInt(nowUnixSeconds()),
  })
  return result
    ? { data: serializeAiModelObservation(result.observation), error: null }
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
  const row = await repository.findModel(key)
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
