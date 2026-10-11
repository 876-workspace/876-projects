import { prisma } from '../../db/index.js'
import type {
  AiHarnessRouteRow,
  AiHarnessRow,
  AiModelRow,
  AiProviderRow,
  AiRouteRow,
} from './ai-catalog.serializers.js'

export async function listProviders(): Promise<AiProviderRow[]> {
  const rows = await prisma.aiProvider.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiProviderRow[]
}

export async function listHarnesses(): Promise<AiHarnessRow[]> {
  const rows = await prisma.aiHarness.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiHarnessRow[]
}

export async function listModels(): Promise<AiModelRow[]> {
  const rows = await prisma.aiModel.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiModelRow[]
}

export async function listRoutes(): Promise<AiRouteRow[]> {
  const rows = await prisma.aiRoute.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiRouteRow[]
}

export async function listHarnessRoutes(): Promise<AiHarnessRouteRow[]> {
  const rows = await prisma.aiHarnessRoute.findMany({
    orderBy: [{ harnessKey: 'asc' }, { routeKey: 'asc' }],
  })
  return rows as AiHarnessRouteRow[]
}

export async function findProvider(key: string): Promise<AiProviderRow | null> {
  const row = await prisma.aiProvider.findFirst({ where: { key } })
  return row as AiProviderRow | null
}

export async function findHarness(key: string): Promise<AiHarnessRow | null> {
  const row = await prisma.aiHarness.findFirst({ where: { key } })
  return row as AiHarnessRow | null
}

export async function findModel(key: string): Promise<AiModelRow | null> {
  const row = await prisma.aiModel.findFirst({ where: { key } })
  return row as AiModelRow | null
}

export async function findRoute(key: string): Promise<AiRouteRow | null> {
  const row = await prisma.aiRoute.findFirst({ where: { key } })
  return row as AiRouteRow | null
}

export async function findHarnessRoute(
  harnessKey: string,
  routeKey: string
): Promise<AiHarnessRouteRow | null> {
  const row = await prisma.aiHarnessRoute.findFirst({
    where: { harnessKey, routeKey },
  })
  return row as AiHarnessRouteRow | null
}

export type CatalogListFilters = {
  q?: string
  providerKey?: string
  organizationKey?: string
  family?: string
  lifecycle?: string
  status?: string
  kind?: string
  capability?: string
  supportsReasoning?: boolean
  harnessKey?: string
  routeKey?: string
  modelKey?: string
  limit?: number
}

function containsQuery(q: string) {
  return [
    { key: { contains: q, mode: 'insensitive' as const } },
    { name: { contains: q, mode: 'insensitive' as const } },
  ]
}

export async function listOrganizationsFiltered(
  filters: CatalogListFilters = {}
) {
  return prisma.aiOrganization.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    orderBy: [{ key: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function listProvidersFiltered(filters: CatalogListFilters = {}) {
  return prisma.aiProvider.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.organizationKey
        ? { organizationKey: filters.organizationKey }
        : {}),
    },
    orderBy: [{ key: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function listModelsFiltered(filters: CatalogListFilters = {}) {
  return prisma.aiModel.findMany({
    where: {
      ...(filters.q
        ? {
            OR: [
              { key: { contains: filters.q, mode: 'insensitive' as const } },
              { name: { contains: filters.q, mode: 'insensitive' as const } },
              { family: { contains: filters.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(filters.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters.family ? { family: filters.family } : {}),
      ...(filters.lifecycle ? { lifecycle: filters.lifecycle } : {}),
      ...(filters.supportsReasoning !== undefined
        ? filters.supportsReasoning
          ? { capabilities: { path: ['reasoning'], equals: true } }
          : { NOT: { capabilities: { path: ['reasoning'], equals: true } } }
        : {}),
    },
    orderBy: [{ key: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function listHarnessesFiltered(filters: CatalogListFilters = {}) {
  return prisma.aiHarness.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.organizationKey
        ? { organizationKey: filters.organizationKey }
        : {}),
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.capability
        ? { capabilities: { has: filters.capability } }
        : {}),
    },
    orderBy: [{ key: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function listRoutesFiltered(filters: CatalogListFilters = {}) {
  return prisma.aiRoute.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    orderBy: [{ key: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function listHarnessModelsFiltered(
  filters: CatalogListFilters = {}
) {
  return prisma.aiHarnessModel.findMany({
    where: {
      ...(filters.harnessKey ? { harnessKey: filters.harnessKey } : {}),
      ...(filters.modelKey ? { modelKey: filters.modelKey } : {}),
      ...(filters.routeKey ? { routeKey: filters.routeKey } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.q
        ? {
            rawModelIdentifier: {
              contains: filters.q,
              mode: 'insensitive' as const,
            },
          }
        : {}),
    },
    orderBy: [
      { harnessKey: 'asc' },
      { routeKey: 'asc' },
      { rawModelIdentifier: 'asc' },
    ],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

export async function findHarnessModelById(id: string) {
  return prisma.aiHarnessModel.findFirst({ where: { id } })
}

export async function listObservationsFiltered(
  filters: CatalogListFilters = {}
) {
  return prisma.aiModelObservation.findMany({
    where: {
      ...(filters.status ? { resolutionStatus: filters.status } : {}),
      ...(filters.harnessKey ? { harnessKey: filters.harnessKey } : {}),
      ...(filters.routeKey ? { routeKey: filters.routeKey } : {}),
      ...(filters.q
        ? {
            rawModelIdentifier: {
              contains: filters.q,
              mode: 'insensitive' as const,
            },
          }
        : {}),
    },
    orderBy: [{ lastSeenAt: 'desc' }],
    take: Math.min(filters.limit ?? 100, 200),
  })
}

// Seed/discovery upserts. Callers implement source precedence: rows created
// or last written by the bootstrap seed (or with no source) may be updated
// from seed values, while rows from higher-confidence sources only receive
// fill-missing writes. Prisma returns loose JSON types; callers narrow them.

export async function findOrganization(key: string) {
  return prisma.aiOrganization.findFirst({ where: { key } })
}

export async function upsertOrganizationByKey(data: {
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
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiOrganization.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function upsertProviderByKey(data: {
  id: string
  key: string
  name: string
  iconKey: string | null
  organizationKey: string | null
  websiteUrl: string | null
  documentationUrl: string | null
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiProvider.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function findModelRow(key: string) {
  return prisma.aiModel.findFirst({ where: { key } })
}

export async function upsertModelByKey(data: {
  id: string
  key: string
  name: string
  providerKey: string
  iconKey: string | null
  aliases: string[]
  family: string | null
  upstreamModelId: string | null
  canonicalModelId: string | null
  developerOrgKey: string | null
  lifecycle: string
  recordClass: string
  verificationStatus: string
  capabilities: unknown
  contextWindow: number | null
  maxOutputTokens: number | null
  releasedAt: bigint | null
  deprecatedAt: bigint | null
  documentationUrl: string | null
  sourceKey: string | null
  firstSeenAt: bigint | null
  lastSeenAt: bigint | null
  lastVerifiedAt: bigint | null
  metadata: unknown
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiModel.upsert({
    where: { key: data.key },
    create: {
      ...data,
      capabilities: data.capabilities ?? undefined,
      metadata: data.metadata ?? undefined,
    },
    update: {
      ...update,
      capabilities: data.capabilities ?? undefined,
      metadata: data.metadata ?? undefined,
    },
  })
}

export async function updateModelFields(
  key: string,
  fields: Record<string, unknown>
) {
  return prisma.aiModel.update({ where: { key }, data: fields as never })
}

export async function upsertHarnessByKey(data: {
  id: string
  key: string
  name: string
  iconKey: string | null
  providerKey: string | null
  capabilities: string[]
  kind: string | null
  status: string
  organizationKey: string | null
  websiteUrl: string | null
  documentationUrl: string | null
  openSource: boolean | null
  repositoryUrl: string | null
  discoveryAdapter: string | null
  verificationStatus: string
  sourceKey: string | null
  firstSeenAt: bigint | null
  lastSeenAt: bigint | null
  lastVerifiedAt: bigint | null
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiHarness.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function upsertRouteByKey(data: {
  id: string
  key: string
  name: string
  gatewayProviderKey: string | null
  kind: string | null
  status: string
  createdAt: bigint
  updatedAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiRoute.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function upsertHarnessRouteLink(data: {
  id: string
  harnessKey: string
  routeKey: string
  providerKey: string | null
  createdAt: bigint
}) {
  return prisma.aiHarnessRoute.upsert({
    where: {
      harnessKey_routeKey: {
        harnessKey: data.harnessKey,
        routeKey: data.routeKey,
      },
    },
    create: data,
    update: {},
  })
}

export async function upsertHarnessModelBinding(data: {
  id: string
  harnessKey: string
  modelKey: string
  routeKey: string | null
  rawModelIdentifier: string
  displayName: string | null
  status: string
  optionDescriptors: unknown
  sourceKey: string | null
  lastVerifiedAt: bigint | null
  updatedAt: bigint
  createdAt: bigint
}) {
  // find-then-write: the identity includes a nullable routeKey, which
  // Prisma's upsert-where types as non-nullable. findFirst treats null as
  // IS NULL, so tenant/global bindings resolve correctly.
  const existing = await prisma.aiHarnessModel.findFirst({
    where: {
      harnessKey: data.harnessKey,
      routeKey: data.routeKey,
      rawModelIdentifier: data.rawModelIdentifier,
    },
  })
  if (!existing) {
    return prisma.aiHarnessModel.create({
      data: { ...data, optionDescriptors: data.optionDescriptors ?? [] },
    })
  }
  return prisma.aiHarnessModel.update({
    where: { id: existing.id },
    data: {
      displayName: data.displayName,
      status: data.status,
      optionDescriptors: data.optionDescriptors ?? [],
      sourceKey: data.sourceKey,
      lastVerifiedAt: data.lastVerifiedAt,
      updatedAt: data.updatedAt,
    },
  })
}

export async function upsertModelAliasRecord(data: {
  id: string
  modelKey: string
  alias: string
  scope: string
  harnessKey: string | null
  routeKey: string | null
  sourceKey: string | null
  createdAt: bigint
  lastSeenAt: bigint
}) {
  // find-then-write for the same nullable-identity reason as above.
  const existing = await prisma.aiModelAlias.findFirst({
    where: {
      scope: data.scope,
      harnessKey: data.harnessKey,
      routeKey: data.routeKey,
      alias: data.alias,
    },
  })
  if (!existing) return prisma.aiModelAlias.create({ data })
  return prisma.aiModelAlias.update({
    where: { id: existing.id },
    data: { lastSeenAt: data.lastSeenAt },
  })
}

export async function upsertExternalRef(data: {
  id: string
  entityType: string
  entityKey: string
  sourceKey: string
  externalId: string
  externalUrl: string | null
  firstSeenAt: bigint
  lastSeenAt: bigint
}) {
  return prisma.aiCatalogExternalRef.upsert({
    where: {
      entityType_sourceKey_externalId: {
        entityType: data.entityType,
        sourceKey: data.sourceKey,
        externalId: data.externalId,
      },
    },
    create: data,
    update: { lastSeenAt: data.lastSeenAt, entityKey: data.entityKey },
  })
}

export async function upsertModelOrganizationLink(data: {
  id: string
  modelKey: string
  organizationKey: string
  role: string
  isPrimary: boolean
  createdAt: bigint
}) {
  return prisma.aiModelOrganization.upsert({
    where: {
      modelKey_organizationKey_role: {
        modelKey: data.modelKey,
        organizationKey: data.organizationKey,
        role: data.role,
      },
    },
    create: data,
    update: { isPrimary: data.isPrimary },
  })
}

export async function ensureCatalogSource(data: {
  id: string
  key: string
  name: string
  type: string
  enabled: boolean
  priority: number
  createdAt: bigint
  updatedAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return prisma.aiCatalogSource.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function createSyncRun(data: {
  id: string
  sourceKey: string
  startedAt: bigint
}) {
  return prisma.aiCatalogSyncRun.create({
    data: { ...data, status: 'running' },
  })
}

export async function finishSyncRun(
  id: string,
  patch: {
    completedAt: bigint
    status: string
    entitiesSeen: number
    entitiesCreated: number
    entitiesUpdated: number
    aliasesAdded: number
    conflicts: number
    failures: number
    errorSummary: string | null
  }
) {
  return prisma.aiCatalogSyncRun.update({ where: { id }, data: patch })
}

// Execution-time resolution. Lookup order per call site: exact canonical
// key -> harness-scoped alias -> global alias -> external reference.
// Fuzzy matching is never authoritative here; it may only suggest
// reconciliation candidates elsewhere.

export async function findAliasRecord(
  alias: string,
  scope: { harnessKey?: string | null; routeKey?: string | null } = {}
) {
  if (scope.harnessKey) {
    const scoped =
      (await prisma.aiModelAlias.findFirst({
        where: {
          alias,
          scope: 'harness',
          harnessKey: scope.harnessKey,
          routeKey: scope.routeKey ?? null,
        },
      })) ??
      (await prisma.aiModelAlias.findFirst({
        where: { alias, scope: 'harness', harnessKey: scope.harnessKey },
      }))
    if (scoped) return scoped
  }
  return prisma.aiModelAlias.findFirst({ where: { alias, scope: 'global' } })
}

export async function findExternalRefRecord(
  sourceKey: string | null,
  externalId: string
) {
  return prisma.aiCatalogExternalRef.findFirst({
    where: sourceKey ? { sourceKey, externalId } : { externalId },
  })
}

export async function findHarnessModelRecord(
  harnessKey: string,
  routeKey: string | null,
  rawModelIdentifier: string
) {
  return (
    (await prisma.aiHarnessModel.findFirst({
      where: { harnessKey, routeKey, rawModelIdentifier },
    })) ??
    (await prisma.aiHarnessModel.findFirst({
      where: { harnessKey, rawModelIdentifier },
    }))
  )
}

export async function findObservationRecord(
  tenantId: string | null,
  normalizedIdentifier: string,
  harnessKey: string | null,
  routeKey: string | null
) {
  return prisma.aiModelObservation.findFirst({
    where: { tenantId, normalizedIdentifier, harnessKey, routeKey },
  })
}

export async function upsertObservationRecord(data: {
  id: string
  tenantId: string | null
  rawModelIdentifier: string
  normalizedIdentifier: string
  harnessKey: string | null
  routeKey: string | null
  reportedProviderKey: string | null
  firstSeenAt: bigint
  lastSeenAt: bigint
  metadata: unknown
  createdAt: bigint
  updatedAt: bigint
}) {
  const existing = await findObservationRecord(
    data.tenantId,
    data.normalizedIdentifier,
    data.harnessKey,
    data.routeKey
  )
  if (!existing) {
    return prisma.aiModelObservation.create({
      data: { ...data, metadata: data.metadata ?? undefined },
    })
  }
  return prisma.aiModelObservation.update({
    where: { id: existing.id },
    data: {
      lastSeenAt: data.lastSeenAt,
      occurrenceCount: existing.occurrenceCount + 1,
      rawModelIdentifier: data.rawModelIdentifier,
      reportedProviderKey:
        data.reportedProviderKey ?? existing.reportedProviderKey,
      updatedAt: data.updatedAt,
    },
  })
}
