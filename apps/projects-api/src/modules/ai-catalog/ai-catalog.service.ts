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
import type {
  AiHarness,
  AiHarnessRoute,
  AiModel,
  AiProvider,
  AiRoute,
  ResolvedAiAttribution,
} from '@876/projects/contracts'
import type { ServiceResult } from '../../http/result.js'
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
  serializeAiHarnessRoute,
  serializeAiModel,
  serializeAiProvider,
  serializeAiRoute,
} from './ai-catalog.serializers.js'
import type { ResolveAttributionBody } from './ai-catalog.schemas.js'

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
  const found = findDeliveryHarness(key)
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
