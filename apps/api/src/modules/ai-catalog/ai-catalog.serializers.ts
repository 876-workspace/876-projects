import {
  aiCatalogDeprecationSchema,
  aiCatalogSearchResultSchema,
  aiCatalogSourceStatusSchema,
  aiCatalogSyncRunSchema,
  aiHarnessModelSchema,
  aiHarnessRouteSchema,
  aiHarnessSchema,
  aiModelObservationSchema,
  aiModelPriceSchema,
  aiModelSchema,
  aiOrganizationSchema,
  aiProviderSchema,
  aiRouteSchema,
  resolvedAiAttributionSchema,
  type AiCatalogDeprecation,
  type AiCatalogFamilyPathNode,
  type AiCatalogMatchField,
  type AiCatalogSearchResult,
  type AiCatalogSourceStatus,
  type AiCatalogSyncRun,
  type AiHarness,
  type AiHarnessModel,
  type AiHarnessRoute,
  type AiModel,
  type AiModelObservation,
  type AiModelPrice,
  type AiOrganization,
  type AiProvider,
  type AiRoute,
  type ResolvedAiAttribution,
} from '@876/projects/contracts'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import {
  aiModelEnrichmentSchema,
  aiProviderModelSchema,
  type AiProviderModel,
} from '@876/projects/ai-runtime'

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
  familyKey?: string | null
  familyRecord?: { name: string } | null
  description?: string | null
  knowledgeCutoff?: string | null
  openWeights?: boolean | null
  lastUpdatedAt?: DbTime | null
  upstreamModelId?: string | null
  developerOrgKey?: string | null
  developerName?: string | null
  developerLogoKey?: string | null
  developerOrg?: { name: string; logoKey?: string | null } | null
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
  impliedOptions?: unknown
  sourceKey: string | null
  firstSeenAt: DbTime | null
  lastSeenAt: DbTime | null
  lastVerifiedAt: DbTime | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiProviderModelRow = {
  id: string
  providerKey: string
  modelKey: string
  routeKey: string | null
  rawModelIdentifier: string
  status: string
  optionDescriptors: unknown
  impliedOptions?: unknown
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
  affectedExecutionCount?: number
  executionsUpdated?: number
  resolvedModelKey: string | null
  resolutionStatus: string
  resolvedAt?: DbTime | null
  resolutionNote?: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export function serializeAiProvider(row: AiProviderRow): AiProvider {
  return aiProviderSchema.parse({
    object: 'projects.ai-provider',
    id: row.id,
    key: row.key,
    name: row.name,
    iconKey: row.iconKey,
    organizationKey: row.organizationKey,
    websiteUrl: row.websiteUrl,
    documentationUrl: row.documentationUrl,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiModel(row: AiModelRow): AiModel {
  return aiModelSchema.parse({
    object: 'projects.ai-model',
    id: row.id,
    key: row.key,
    name: row.name,
    providerKey: row.providerKey,
    iconKey: row.iconKey,
    aliases: row.aliases,
    familyKey: row.familyKey ?? null,
    familyName: row.familyRecord?.name ?? null,
    description: row.description,
    knowledgeCutoff: row.knowledgeCutoff,
    openWeights: row.openWeights,
    lastUpdatedAt:
      row.lastUpdatedAt == null ? null : fromDbUnixSeconds(row.lastUpdatedAt),
    upstreamModelId: row.upstreamModelId,
    developerOrgKey: row.developerOrgKey,
    developerName: row.developerName ?? row.developerOrg?.name ?? null,
    developerLogoKey: row.developerLogoKey ?? row.developerOrg?.logoKey ?? null,
    firstSeenAt:
      row.firstSeenAt == null ? null : fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt:
      row.lastSeenAt == null ? null : fromDbUnixSeconds(row.lastSeenAt),
    lastVerifiedAt:
      row.lastVerifiedAt == null ? null : fromDbUnixSeconds(row.lastVerifiedAt),
    metadata: row.metadata,
    lifecycle: row.lifecycle,
    recordClass: row.recordClass,
    verificationStatus: row.verificationStatus,
    capabilities: row.capabilities,
    contextWindow: row.contextWindow,
    maxOutputTokens: row.maxOutputTokens,
    releasedAt:
      row.releasedAt == null ? null : fromDbUnixSeconds(row.releasedAt),
    deprecatedAt:
      row.deprecatedAt == null ? null : fromDbUnixSeconds(row.deprecatedAt),
    documentationUrl: row.documentationUrl,
    sourceKey: row.sourceKey,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarness(row: AiHarnessRow): AiHarness {
  return aiHarnessSchema.parse({
    object: 'projects.ai-harness',
    id: row.id,
    key: row.key,
    name: row.name,
    iconKey: row.iconKey,
    providerKey: row.providerKey,
    capabilities: row.capabilities,
    kind: row.kind,
    status: row.status,
    organizationKey: row.organizationKey,
    websiteUrl: row.websiteUrl,
    documentationUrl: row.documentationUrl,
    openSource: row.openSource,
    repositoryUrl: row.repositoryUrl,
    discoveryAdapter: row.discoveryAdapter,
    sourceKey: row.sourceKey,
    firstSeenAt:
      row.firstSeenAt == null ? null : fromDbUnixSeconds(row.firstSeenAt),
    lastSeenAt:
      row.lastSeenAt == null ? null : fromDbUnixSeconds(row.lastSeenAt),
    lastVerifiedAt:
      row.lastVerifiedAt == null ? null : fromDbUnixSeconds(row.lastVerifiedAt),
    verificationStatus: row.verificationStatus,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiRoute(row: AiRouteRow): AiRoute {
  return aiRouteSchema.parse({
    object: 'projects.ai-route',
    id: row.id,
    key: row.key,
    name: row.name,
    gatewayProviderKey: row.gatewayProviderKey,
    kind: row.kind,
    status: row.status,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarnessRoute(
  row: AiHarnessRouteRow
): AiHarnessRoute {
  return aiHarnessRouteSchema.parse({
    object: 'projects.ai-harness-route',
    id: row.id,
    harnessKey: row.harnessKey,
    routeKey: row.routeKey,
    providerKey: row.providerKey,
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export function serializeAiOrganization(
  row: AiOrganizationRow
): AiOrganization {
  return aiOrganizationSchema.parse({
    object: 'projects.ai-organization',
    id: row.id,
    key: row.key,
    name: row.name,
    legalName: row.legalName,
    type: row.type,
    status: row.status,
    websiteUrl: row.websiteUrl,
    documentationUrl: row.documentationUrl,
    description: row.description,
    countryCode: row.countryCode,
    logoKey: row.logoKey,
    sourceKey: row.sourceKey,
    verificationStatus: row.verificationStatus,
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
    impliedOptions: row.impliedOptions ?? {},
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

export function serializeAiProviderModel(
  row: AiProviderModelRow
): AiProviderModel {
  return aiProviderModelSchema.parse({
    object: 'projects.ai-provider-model',
    id: row.id,
    providerKey: row.providerKey,
    modelKey: row.modelKey,
    routeKey: row.routeKey,
    rawModelIdentifier: row.rawModelIdentifier,
    status: row.status,
    optionDescriptors: row.optionDescriptors,
    impliedOptions: row.impliedOptions ?? {},
    sourceKey: row.sourceKey,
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
  row: AiModelObservationRow,
  extra?: { affectedExecutionCount?: number; executionsUpdated?: number }
): AiModelObservation {
  const metadata = row.metadata as { enrichment?: unknown } | null | undefined
  const enrichment = aiModelEnrichmentSchema.safeParse(metadata?.enrichment)
  const affectedExecutionCount =
    extra?.affectedExecutionCount ?? row.affectedExecutionCount
  const executionsUpdated = extra?.executionsUpdated ?? row.executionsUpdated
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
    ...(affectedExecutionCount !== undefined ? { affectedExecutionCount } : {}),
    ...(executionsUpdated !== undefined ? { executionsUpdated } : {}),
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

export function extractModelEfforts(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return []
  }
  const raw = (metadata as { reasoningOptions?: unknown }).reasoningOptions
  if (!Array.isArray(raw)) return []
  const efforts: string[] = []
  const seen = new Set<string>()
  const push = (value: unknown) => {
    if (typeof value !== 'string') return
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    efforts.push(trimmed)
  }
  for (const entry of raw) {
    if (typeof entry === 'string') {
      push(entry)
    } else if (
      entry &&
      typeof entry === 'object' &&
      (entry as { type?: unknown }).type === 'effort' &&
      Array.isArray((entry as { values?: unknown }).values)
    ) {
      for (const value of (entry as { values: unknown[] }).values) {
        push(value)
      }
    }
  }
  return efforts
}

export type CatalogSearchModelRow = AiModelRow & {
  familyPath: AiCatalogFamilyPathNode[]
  matchedOn: AiCatalogMatchField
  matchRank: number
  usage30d: number
  installed: boolean
  deprecated: boolean
}

export type DecimalLike = { toString(): string } | string

export type AiModelRoutePricingRow = {
  id: string
  modelKey: string
  routeKey: string
  providerKey: string | null
  serviceTier: string | null
  pricingRules: unknown
  inputPerMillion: DecimalLike | null
  outputPerMillion: DecimalLike | null
  cachedInputPerMillion: DecimalLike | null
  cacheWritePerMillion: DecimalLike | null
  reasoningPerMillion: DecimalLike | null
  currency: string
  effectiveFrom: DbTime
  effectiveTo: DbTime | null
  sourceKey: string | null
  route?: { key: string; name: string } | null
  provider?: { key: string; name: string } | null
}

function serializeDecimalString(
  value: DecimalLike | null | undefined
): string | null {
  if (value === null || value === undefined) return null
  return typeof value === 'string' ? value : value.toString()
}

export function serializeAiModelPrice(row: AiModelRoutePricingRow): AiModelPrice {
  const rawRules = Array.isArray(row.pricingRules) ? row.pricingRules : []
  return aiModelPriceSchema.parse({
    routeKey: row.routeKey,
    routeName: row.route?.name ?? row.routeKey,
    providerKey: row.providerKey ?? null,
    providerName: row.provider?.name ?? row.providerKey ?? null,
    serviceTier: row.serviceTier ?? null,
    inputPerMillion: serializeDecimalString(row.inputPerMillion),
    outputPerMillion: serializeDecimalString(row.outputPerMillion),
    cachedInputPerMillion: serializeDecimalString(row.cachedInputPerMillion),
    cacheWritePerMillion: serializeDecimalString(row.cacheWritePerMillion),
    reasoningPerMillion: serializeDecimalString(row.reasoningPerMillion),
    pricingRules: rawRules,
    currency: row.currency,
    effectiveFrom: fromDbUnixSeconds(row.effectiveFrom),
    sourceKey: row.sourceKey ?? null,
  })
}

export function serializeCatalogSearchResult(
  row: CatalogSearchModelRow
): AiCatalogSearchResult {
  const model = serializeAiModel(row)
  return aiCatalogSearchResultSchema.parse({
    model,
    familyPath: row.familyPath,
    efforts: extractModelEfforts(row.metadata),
    matchedOn: row.matchedOn,
    usage30d: row.usage30d,
    installed: row.installed,
    deprecated: row.deprecated,
  })
}

export type AiCatalogSyncRunRow = {
  id: string
  sourceKey: string
  startedAt: DbTime
  completedAt: DbTime | null
  status: string
  entitiesSeen: number
  entitiesCreated: number
  entitiesUpdated: number
  entitiesUnchanged: number
  entitiesSkippedByPrecedence: number
  aliasesAdded: number
  conflicts: number
  failures: number
  errorSummary: string | null
}

export function serializeAiCatalogSyncRun(
  row: AiCatalogSyncRunRow
): AiCatalogSyncRun {
  return aiCatalogSyncRunSchema.parse({
    id: row.id,
    sourceKey: row.sourceKey,
    startedAt: fromDbUnixSeconds(row.startedAt),
    completedAt:
      row.completedAt == null ? null : fromDbUnixSeconds(row.completedAt),
    status: row.status,
    entitiesSeen: row.entitiesSeen,
    entitiesCreated: row.entitiesCreated,
    entitiesUpdated: row.entitiesUpdated,
    entitiesUnchanged: row.entitiesUnchanged,
    entitiesSkippedByPrecedence: row.entitiesSkippedByPrecedence,
    aliasesAdded: row.aliasesAdded,
    conflicts: row.conflicts,
    failures: row.failures,
    errorSummary: row.errorSummary,
    notModified: row.errorSummary === 'not-modified',
  })
}

export type AiCatalogSourceWithRunsRow = {
  key: string
  name: string
  type: string
  enabled: boolean
  priority: number
  lastCheckedAt: DbTime | null
  lastSyncAt: DbTime | null
  lastSuccessfulSyncAt: DbTime | null
  syncRuns?: AiCatalogSyncRunRow[]
}

export function serializeAiCatalogSourceStatus(
  row: AiCatalogSourceWithRunsRow
): AiCatalogSourceStatus {
  const lastRun = row.syncRuns?.[0]
    ? serializeAiCatalogSyncRun(row.syncRuns[0])
    : null
  return aiCatalogSourceStatusSchema.parse({
    key: row.key,
    name: row.name,
    type: row.type,
    enabled: row.enabled,
    priority: row.priority,
    lastCheckedAt:
      row.lastCheckedAt == null ? null : fromDbUnixSeconds(row.lastCheckedAt),
    lastSyncAt:
      row.lastSyncAt == null ? null : fromDbUnixSeconds(row.lastSyncAt),
    lastSuccessfulSyncAt:
      row.lastSuccessfulSyncAt == null
        ? null
        : fromDbUnixSeconds(row.lastSuccessfulSyncAt),
    lastRun,
  })
}

export function serializeAiCatalogDeprecation(row: {
  modelKey: string
  modelName: string
  lifecycle: string
  deprecatedAt: DbTime | null
  replacementModelKey: string | null
  replacementModelName: string | null
  executions30d: number
  lastUsedAt: DbTime | null
  inRoutingPolicy: boolean
}): AiCatalogDeprecation {
  return aiCatalogDeprecationSchema.parse({
    modelKey: row.modelKey,
    modelName: row.modelName,
    lifecycle: row.lifecycle,
    deprecatedAt:
      row.deprecatedAt == null ? null : fromDbUnixSeconds(row.deprecatedAt),
    replacementModelKey: row.replacementModelKey,
    replacementModelName: row.replacementModelName,
    executions30d: row.executions30d,
    lastUsedAt:
      row.lastUsedAt == null ? null : fromDbUnixSeconds(row.lastUsedAt),
    inRoutingPolicy: row.inRoutingPolicy,
  })
}
