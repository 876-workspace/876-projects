import {
  aiDiscoveredHarnessModelSchema,
  aiHarnessModelSchema,
  aiHarnessRouteSchema,
  aiHarnessSchema,
  aiModelObservationSchema,
  aiModelSchema,
  aiOrganizationSchema,
  aiProviderSchema,
  aiRouteSchema,
  resolvedAiAttributionSchema,
  type AiDiscoveredHarnessModel,
  type AiHarness,
  type AiHarnessModel,
  type AiHarnessRoute,
  type AiModel,
  type AiModelObservation,
  type AiOrganization,
  type AiProvider,
  type AiRoute,
  type ResolvedAiAttribution,
} from '@876/projects/contracts'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { aiModelEnrichmentSchema } from '@876/projects/ai-runtime'

type DbTime = bigint | number

export type AiProviderRow = {
  sourceKey?: string | null
  id: string
  key: string
  name: string
  iconKey: string | null
  organizationKey?: string | null
  websiteUrl?: string | null
  documentationUrl?: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiModelRow = {
  id: string
  key: string
  name: string
  providerKey: string
  iconKey: string | null
  aliases: string[]
  family?: string | null
  upstreamModelId?: string | null
  developerOrgKey?: string | null
  lifecycle?: string | null
  recordClass?: string | null
  verificationStatus?: string | null
  capabilities?: unknown
  contextWindow?: number | null
  maxOutputTokens?: number | null
  releasedAt?: DbTime | null
  deprecatedAt?: DbTime | null
  documentationUrl?: string | null
  sourceKey?: string | null
  firstSeenAt?: DbTime | null
  lastSeenAt?: DbTime | null
  lastVerifiedAt?: DbTime | null
  metadata?: unknown
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiHarnessRow = {
  id: string
  key: string
  name: string
  iconKey: string | null
  providerKey: string | null
  capabilities: string[]
  kind?: string | null
  status?: string | null
  organizationKey?: string | null
  websiteUrl?: string | null
  documentationUrl?: string | null
  openSource?: boolean | null
  repositoryUrl?: string | null
  discoveryAdapter?: string | null
  verificationStatus?: string | null
  sourceKey?: string | null
  firstSeenAt?: DbTime | null
  lastSeenAt?: DbTime | null
  lastVerifiedAt?: DbTime | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiRouteRow = {
  sourceKey?: string | null
  id: string
  key: string
  name: string
  gatewayProviderKey: string | null
  kind?: string | null
  status?: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiHarnessRouteRow = {
  id: string
  harnessKey: string
  routeKey: string
  providerKey: string | null
  createdAt: DbTime
}

export type AiOrganizationRow = {
  lastVerifiedAt?: DbTime | null
  id: string
  key: string
  name: string
  legalName: string | null
  type: string
  status: string
  websiteUrl: string | null
  documentationUrl: string | null
  description: string | null
  countryCode: string | null
  logoKey: string | null
  sourceKey: string | null
  verificationStatus: string
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiHarnessModelRow = {
  id: string
  harnessKey: string
  modelKey: string
  routeKey: string | null
  rawModelIdentifier: string
  displayName: string | null
  status: string
  optionDescriptors: unknown
  sourceKey: string | null
  firstSeenAt: DbTime | null
  lastSeenAt: DbTime | null
  lastVerifiedAt: DbTime | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiModelObservationRow = {
  id: string
  tenantId: string | null
  rawModelIdentifier: string
  normalizedIdentifier: string | null
  harnessKey: string | null
  routeKey: string | null
  reportedProviderKey: string | null
  metadata?: unknown
  firstSeenAt: DbTime
  lastSeenAt: DbTime
  occurrenceCount: number
  resolvedModelKey: string | null
  resolutionStatus: string
  resolvedAt?: DbTime | null
  resolutionNote?: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiDiscoveredHarnessModelRow = {
  id: string
  tenantId: string
  machineId: string
  harnessKey: string
  accountRef: string
  rawModelIdentifier: string
  canonicalModelKey: string | null
  observationId: string | null
  source: string
  harnessVersion: string | null
  loginFingerprint: string | null
  configLocation: string | null
  status: string
  firstSeenAt: DbTime
  lastSeenAt: DbTime
  createdAt: DbTime
  updatedAt: DbTime
}

export function serializeAiProvider(row: AiProviderRow): AiProvider {
  return aiProviderSchema.parse({
    ...row,
    object: 'projects.ai-provider',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiModel(row: AiModelRow): AiModel {
  return aiModelSchema.parse({
    ...row,
    object: 'projects.ai-model',
    firstSeenAt:
      row.firstSeenAt == null ? null : fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt:
      row.lastSeenAt == null ? null : fromDbUnixSeconds(row.lastSeenAt),
    lastVerifiedAt:
      row.lastVerifiedAt == null ? null : fromDbUnixSeconds(row.lastVerifiedAt),
    releasedAt:
      row.releasedAt == null ? null : fromDbUnixSeconds(row.releasedAt),
    deprecatedAt:
      row.deprecatedAt == null ? null : fromDbUnixSeconds(row.deprecatedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarness(row: AiHarnessRow): AiHarness {
  return aiHarnessSchema.parse({
    ...row,
    object: 'projects.ai-harness',
    firstSeenAt:
      row.firstSeenAt == null ? null : fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt:
      row.lastSeenAt == null ? null : fromDbUnixSeconds(row.lastSeenAt),
    lastVerifiedAt:
      row.lastVerifiedAt == null ? null : fromDbUnixSeconds(row.lastVerifiedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiRoute(row: AiRouteRow): AiRoute {
  return aiRouteSchema.parse({
    ...row,
    object: 'projects.ai-route',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarnessRoute(
  row: AiHarnessRouteRow
): AiHarnessRoute {
  return aiHarnessRouteSchema.parse({
    ...row,
    object: 'projects.ai-harness-route',
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export function serializeAiOrganization(
  row: AiOrganizationRow
): AiOrganization {
  return aiOrganizationSchema.parse({
    ...row,
    object: 'projects.ai-organization',
    lastVerifiedAt:
      row.lastVerifiedAt == null ? null : fromDbUnixSeconds(row.lastVerifiedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarnessModel(
  row: AiHarnessModelRow
): AiHarnessModel {
  return aiHarnessModelSchema.parse({
    id: row.id,
    harnessKey: row.harnessKey,
    modelKey: row.modelKey,
    routeKey: row.routeKey,
    rawModelIdentifier: row.rawModelIdentifier,
    displayName: row.displayName,
    status: row.status,
    optionDescriptors: row.optionDescriptors,
    sourceKey: row.sourceKey,
    object: 'projects.ai-harness-model',
    firstSeenAt:
      row.firstSeenAt === null || row.firstSeenAt === undefined
        ? null
        : fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt:
      row.lastSeenAt === null || row.lastSeenAt === undefined
        ? null
        : fromDbUnixSeconds(row.lastSeenAt),
    lastVerifiedAt:
      row.lastVerifiedAt === null || row.lastVerifiedAt === undefined
        ? null
        : fromDbUnixSeconds(row.lastVerifiedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiModelObservation(
  row: AiModelObservationRow
): AiModelObservation {
  const metadata = row.metadata as { enrichment?: unknown } | null | undefined
  const enrichment = aiModelEnrichmentSchema.safeParse(metadata?.enrichment)
  return aiModelObservationSchema.parse({
    id: row.id,
    tenantId: row.tenantId,
    rawModelIdentifier: row.rawModelIdentifier,
    normalizedIdentifier: row.normalizedIdentifier,
    harnessKey: row.harnessKey,
    routeKey: row.routeKey,
    reportedProviderKey: row.reportedProviderKey,
    ...(enrichment.success ? { enrichment: enrichment.data } : {}),
    occurrenceCount: row.occurrenceCount,
    resolvedModelKey: row.resolvedModelKey,
    resolutionStatus: row.resolutionStatus,
    resolvedAt:
      row.resolvedAt == null ? null : fromDbUnixSeconds(row.resolvedAt),
    resolutionNote: row.resolutionNote ?? null,
    object: 'projects.ai-model-observation',
    firstSeenAt: fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt: fromDbUnixSeconds(row.lastSeenAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiDiscoveredHarnessModel(
  row: AiDiscoveredHarnessModelRow
): AiDiscoveredHarnessModel {
  return aiDiscoveredHarnessModelSchema.parse({
    object: 'projects.ai-discovered-harness-model',
    id: row.id,
    tenantId: row.tenantId,
    machineId: row.machineId,
    harnessKey: row.harnessKey,
    accountRef: row.accountRef,
    rawModelIdentifier: row.rawModelIdentifier,
    canonicalModelKey: row.canonicalModelKey,
    observationId: row.observationId,
    source: row.source,
    harnessVersion: row.harnessVersion,
    loginFingerprint: row.loginFingerprint,
    configLocation: row.configLocation,
    status: row.status,
    firstSeenAt: fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt: fromDbUnixSeconds(row.lastSeenAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiAttribution(attribution: {
  provider: AiProviderRow | null
  harness: AiHarnessRow | null
  model: AiModelRow | null
  route: AiRouteRow | null
  harnessRoute: AiHarnessRouteRow | null
}): ResolvedAiAttribution {
  return resolvedAiAttributionSchema.parse({
    object: 'projects.ai-attribution',
    provider: attribution.provider
      ? serializeAiProvider(attribution.provider)
      : null,
    harness: attribution.harness
      ? serializeAiHarness(attribution.harness)
      : null,
    model: attribution.model ? serializeAiModel(attribution.model) : null,
    route: attribution.route ? serializeAiRoute(attribution.route) : null,
    harnessRoute: attribution.harnessRoute
      ? serializeAiHarnessRoute(attribution.harnessRoute)
      : null,
  })
}
