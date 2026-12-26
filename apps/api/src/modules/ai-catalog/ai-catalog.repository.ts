import { Prisma } from '../../db/generated/prisma/client.js'
import {
  findCatalogModel,
  resolveHarnessKey,
} from '@876/projects/shared/ai-branding/index'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  mayRetargetHarnessRow,
  mergeCatalogEntity,
} from './ai-catalog.merge.js'
import {
  db,
  withCatalogTransaction,
} from './ai-catalog.transaction-repository.js'
export { withCatalogTransaction } from './ai-catalog.transaction-repository.js'
export * from './ai-catalog.observation-repository.js'
export * from './ai-catalog.search-repository.js'
import type {
  AiHarnessRouteRow,
  AiHarnessRow,
  AiModelRow,
  AiProviderRow,
  AiRouteRow,
} from './ai-catalog.serializers.js'

export async function listProviders(): Promise<AiProviderRow[]> {
  const rows = await db().aiProvider.findMany({
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
  return rows as AiProviderRow[]
}

export async function resolveCatalogLabels(dimension: string, keys: string[]) {
  const where = { key: { in: keys } }
  const select = { key: true, name: true }
  const rows =
    dimension === 'model' || dimension === 'canonical-model'
      ? await db().aiModel.findMany({ where, select })
      : ['developer', 'model-developer', 'harness-organization'].includes(
            dimension
          )
        ? await db().aiOrganization.findMany({ where, select })
        : ['provider', 'model-provider', 'gateway-provider'].includes(dimension)
          ? await db().aiProvider.findMany({ where, select })
          : dimension === 'harness' || dimension === 'controller'
            ? await db().aiHarness.findMany({ where, select })
            : dimension === 'route'
              ? await db().aiRoute.findMany({ where, select })
              : []
  return new Map(rows.map((row) => [row.key, row.name]))
}

export async function getCatalogUsage(
  tenantId: string,
  kind: 'model' | 'harness' | 'organization' | 'provider' | 'route',
  key: string,
  from: bigint,
  to: bigint
) {
  const identity: Prisma.ExecutionWhereInput =
    kind === 'model'
      ? {
          OR: [
            { canonicalModelKey: key },
            { canonicalModelKey: null, rawModelIdentifier: key },
            {
              canonicalModelKey: null,
              rawModelIdentifier: null,
              modelKey: key,
            },
          ],
        }
      : kind === 'harness'
        ? { harnessKey: key }
        : kind === 'organization'
          ? { OR: [{ modelDeveloperOrgKey: key }, { harnessOrgKey: key }] }
          : kind === 'provider'
            ? { OR: [{ modelProviderKey: key }, { gatewayProviderKey: key }] }
            : { routeKey: key }
  const where = { tenantId, ...identity, createdAt: { gte: from, lt: to } }
  const [executions, versions, routes, controllers, efforts, recentExecutions] =
    await Promise.all([
      db().execution.count({ where }),
      db().execution.groupBy({
        by: ['harnessVersion'],
        where,
        _count: true,
        orderBy: { _count: { harnessVersion: 'desc' } },
        take: 20,
      }),
      db().execution.groupBy({
        by: ['routeKey'],
        where,
        _count: true,
        orderBy: { _count: { routeKey: 'desc' } },
        take: 20,
      }),
      db().execution.groupBy({
        by: ['controllerHarnessKey'],
        where,
        _count: true,
        orderBy: { _count: { controllerHarnessKey: 'desc' } },
        take: 20,
      }),
      db().execution.groupBy({
        by: ['reasoningCanonical'],
        where,
        _count: true,
        orderBy: { _count: { reasoningCanonical: 'desc' } },
        take: 20,
      }),
      db().execution.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 10,
        select: {
          id: true,
          runId: true,
          status: true,
          harnessKey: true,
          reasoningCanonical: true,
          reasoningEffort: true,
          rawReasoningEffort: true,
          createdAt: true,
        },
      }),
    ])
  return {
    executions,
    harnessVersions: versions.map((row) => ({
      version: row.harnessVersion,
      executions: row._count,
    })),
    routes: routes.map((row) => ({
      routeKey: row.routeKey,
      executions: row._count,
    })),
    controllers: controllers.map((row) => ({
      harnessKey: row.controllerHarnessKey,
      executions: row._count,
    })),
    efforts: efforts.map((row) => ({
      effort: row.reasoningCanonical,
      executions: row._count,
    })),
    recentExecutions: recentExecutions.map((row) => ({
      id: row.id,
      runId: row.runId,
      status: row.status,
      harnessKey: row.harnessKey,
      reasoningEffort:
        row.reasoningCanonical ??
        row.reasoningEffort ??
        row.rawReasoningEffort ??
        null,
      createdAt: Number(row.createdAt),
    })),
  }
}

export async function listHarnesses(): Promise<AiHarnessRow[]> {
  const rows = await db().aiHarness.findMany({
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
  return rows as AiHarnessRow[]
}

export async function listModels(): Promise<AiModelRow[]> {
  const rows = await db().aiModel.findMany({
    include: { familyRecord: { select: { name: true } } },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
  return rows as AiModelRow[]
}

/** The columns that name a model, for a read that shows nothing else of it. */
export function listModelNames() {
  return db().aiModel.findMany({
    select: {
      key: true,
      name: true,
      aliases: true,
      developerOrgKey: true,
      providerKey: true,
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
}

export async function listRoutes(): Promise<AiRouteRow[]> {
  const rows = await db().aiRoute.findMany({
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  })
  return rows as AiRouteRow[]
}

export async function listHarnessRoutes(): Promise<AiHarnessRouteRow[]> {
  const rows = await db().aiHarnessRoute.findMany({
    orderBy: [{ harnessKey: 'asc' }, { routeKey: 'asc' }],
  })
  return rows as AiHarnessRouteRow[]
}

export async function findProvider(key: string) {
  return db().aiProvider.findUnique({ where: { key } })
}

export async function findHarness(key: string) {
  const exact = await db().aiHarness.findUnique({ where: { key } })
  const canonicalKey = resolveHarnessKey(key)
  if (exact || canonicalKey === key) return exact
  return db().aiHarness.findUnique({ where: { key: canonicalKey } })
}

const MODEL_DETAIL_INCLUDE = {
  familyRecord: { select: { name: true } },
  developerOrg: { select: { name: true, logoKey: true } },
} as const

async function findModelByExactKey(key: string): Promise<AiModelRow | null> {
  const row = await db().aiModel.findFirst({
    where: { key },
    include: MODEL_DETAIL_INCLUDE,
  })
  return row as AiModelRow | null
}

async function findModelByAlias(
  alias: string,
  scope: { tenantId?: string | null; harnessKey?: string | null }
): Promise<AiModelRow | null> {
  const aliasRow = await findAliasRecord(alias, {
    tenantId: scope.tenantId ?? null,
    harnessKey: scope.harnessKey ?? null,
    routeKey: null,
  })
  if (aliasRow?.modelKey) {
    const resolved = await findModelByExactKey(aliasRow.modelKey)
    if (resolved) return resolved
  }
  const byArray = await db().aiModel.findFirst({
    where: { aliases: { has: alias } },
    include: MODEL_DETAIL_INCLUDE,
  })
  return byArray as AiModelRow | null
}

/**
 * Every model's matching fields, with global aliases folded into the recorded
 * ones: what a reported id with a prefix is matched against.
 */
export async function listModelIdentities(client = db()) {
  const [models, aliases] = await Promise.all([
    client.aiModel.findMany({
      select: {
        key: true,
        name: true,
        aliases: true,
        developerOrgKey: true,
        providerKey: true,
      },
    }),
    client.aiModelAlias.findMany({
      where: { scope: 'global' },
      select: { alias: true, modelKey: true },
    }),
  ])
  const global = new Map<string, string[]>()
  for (const { alias, modelKey } of aliases)
    global.set(modelKey, [...(global.get(modelKey) ?? []), alias])
  return models.map((model) => ({
    ...model,
    aliases: [...model.aliases, ...(global.get(model.key) ?? [])],
  }))
}

export async function findModel(
  key: string,
  options?: { tenantId?: string | null }
): Promise<AiModelRow | null> {
  const candidate = key.trim()
  if (!candidate) return null

  const exact = await findModelByExactKey(candidate)
  if (exact) return exact

  const tenantId = options?.tenantId ?? null
  const slash = candidate.indexOf('/')
  const prefix =
    slash > 0 && slash < candidate.length - 1
      ? candidate.slice(0, slash).trim()
      : null
  const harnessKey = prefix ? resolveHarnessKey(prefix) : null

  const byAlias = await findModelByAlias(candidate, { tenantId, harnessKey })
  if (byAlias) return byAlias

  if (prefix) {
    const stripped = candidate.slice(slash + 1).trim()
    if (stripped) {
      const strippedExact = await findModelByExactKey(stripped)
      if (strippedExact) return strippedExact

      const strippedAlias = await findModelByAlias(stripped, {
        tenantId,
        harnessKey,
      })
      if (strippedAlias) return strippedAlias

      const innerSlash = stripped.lastIndexOf('/')
      if (innerSlash > 0 && innerSlash < stripped.length - 1) {
        const bare = stripped.slice(innerSlash + 1).trim()
        if (bare) {
          const bareExact = await findModelByExactKey(bare)
          if (bareExact) return bareExact
          const bareAlias = await findModelByAlias(bare, {
            tenantId,
            harnessKey,
          })
          if (bareAlias) return bareAlias
        }
      }
    }
  }

  const matched = findCatalogModel(candidate, await listModelIdentities())
  return matched ? findModelByExactKey(matched.key) : null
}

export async function findRoute(key: string) {
  return db().aiRoute.findUnique({ where: { key } })
}

export async function findHarnessRoute(
  harnessKey: string,
  routeKey: string
): Promise<AiHarnessRouteRow | null> {
  const row = await db().aiHarnessRoute.findFirst({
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
  startingAfter?: string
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
  return db().aiOrganization.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function listProvidersFiltered(filters: CatalogListFilters = {}) {
  return db().aiProvider.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.organizationKey
        ? { organizationKey: filters.organizationKey }
        : {}),
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function listModelsFiltered(filters: CatalogListFilters = {}) {
  return db().aiModel.findMany({
    include: MODEL_DETAIL_INCLUDE,
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters.organizationKey
        ? { developerOrgKey: filters.organizationKey }
        : {}),
      ...(filters.family
        ? {
            AND: [
              {
                OR: [
                  { familyKey: filters.family },
                  { familyRecord: { parentKey: filters.family } },
                ],
              },
            ],
          }
        : {}),
      ...(filters.lifecycle ? { lifecycle: filters.lifecycle } : {}),
      ...(filters.supportsReasoning !== undefined
        ? filters.supportsReasoning
          ? { capabilities: { path: ['reasoning'], equals: true } }
          : { NOT: { capabilities: { path: ['reasoning'], equals: true } } }
        : {}),
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function listHarnessesFiltered(filters: CatalogListFilters = {}) {
  return db().aiHarness.findMany({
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
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function listRoutesFiltered(filters: CatalogListFilters = {}) {
  return db().aiRoute.findMany({
    where: {
      ...(filters.q ? { OR: containsQuery(filters.q) } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function listActiveClaudeModelKeys(): Promise<string[]> {
  const rows = await db().aiModel.findMany({
    where: { key: { startsWith: 'claude-' }, lifecycle: 'active' },
    select: { key: true },
  })
  return rows.map((row) => row.key)
}

export async function listHarnessModelBindings(harnessKeys: string[]) {
  return db().aiHarnessModel.findMany({
    where: { harnessKey: { in: harnessKeys } },
    select: {
      harnessKey: true,
      modelKey: true,
      rawModelIdentifier: true,
      optionDescriptors: true,
    },
  })
}

export async function listHarnessModelsFiltered(
  filters: CatalogListFilters = {}
) {
  return db().aiHarnessModel.findMany({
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
      { id: 'asc' },
    ],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function findHarnessModelById(id: string) {
  return db().aiHarnessModel.findFirst({ where: { id } })
}

export async function listProviderModelsFiltered(
  filters: CatalogListFilters = {}
) {
  return db().aiProviderModel.findMany({
    where: {
      ...(filters.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters.modelKey ? { modelKey: filters.modelKey } : {}),
      ...(filters.routeKey ? { routeKey: filters.routeKey } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.q
        ? { rawModelIdentifier: { contains: filters.q, mode: 'insensitive' } }
        : {}),
    },
    orderBy: { id: 'asc' },
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function upsertProviderModelBinding(data: {
  id: string
  providerKey: string
  modelKey: string
  routeKey: string | null
  rawModelIdentifier: string
  optionDescriptors: Prisma.InputJsonValue | null
  sourceKey: string | null
  lastVerifiedAt: bigint | null
  metadata: Prisma.InputJsonValue | null
  createdAt: bigint
  updatedAt: bigint
}) {
  const routeIdentity = data.routeKey ?? ''
  const where = {
    providerKey_routeIdentity_rawModelIdentifier: {
      providerKey: data.providerKey,
      routeIdentity,
      rawModelIdentifier: data.rawModelIdentifier,
    },
  }
  const existing = await db().aiProviderModel.findUnique({ where })
  const source = existing?.sourceKey
    ? await findCatalogSource(existing.sourceKey)
    : null
  const incomingSource = data.sourceKey
    ? await findCatalogSource(data.sourceKey)
    : null
  const merged = mergeCatalogEntity({
    existing,
    incoming: data,
    existingSource: existing?.sourceKey,
    existingSourcePriority: source?.priority,
    incomingSource: data.sourceKey,
    incomingSourcePriority: incomingSource?.priority,
    identityFields: ['modelKey'],
  })
  if (merged.result === 'conflicted')
    throw new Error('Conflicting provider model identity')
  const update = merged.data
  const row = await db().aiProviderModel.upsert({
    where,
    create: {
      ...data,
      optionDescriptors: data.optionDescriptors ?? [],
      metadata: data.metadata ?? undefined,
      routeIdentity,
      status: 'active',
      firstSeenAt: data.createdAt,
      lastSeenAt: data.updatedAt,
    },
    update: {
      optionDescriptors: update.optionDescriptors ?? [],
      metadata: update.metadata ?? undefined,
      sourceKey: update.sourceKey,
      lastVerifiedAt: update.lastVerifiedAt,
      updatedAt: update.updatedAt,
      lastSeenAt: data.updatedAt,
    },
  })
  if (row.modelKey !== data.modelKey)
    throw new Error('Conflicting provider model identity')
  return row
}

export async function findRuntimeProfiles(
  harnessKey: string,
  modelKey: string,
  routeKey: string | null
) {
  const harness =
    (await db().aiHarnessModel.findFirst({
      where: { harnessKey, modelKey, routeKey, status: 'active' },
      orderBy: { id: 'asc' },
    })) ??
    (routeKey
      ? await db().aiHarnessModel.findFirst({
          where: { harnessKey, modelKey, routeKey: null, status: 'active' },
          orderBy: { id: 'asc' },
        })
      : null)
  if (harness)
    return {
      source: 'harness' as const,
      descriptors: harness.optionDescriptors,
    }
  const model = await db().aiModel.findUnique({
    where: { key: modelKey },
    select: { providerKey: true },
  })
  if (!model) return { source: 'unknown' as const, descriptors: [] }
  const provider =
    (await db().aiProviderModel.findFirst({
      where: {
        modelKey,
        providerKey: model.providerKey,
        routeKey,
        status: 'active',
      },
      orderBy: { id: 'asc' },
    })) ??
    (routeKey
      ? await db().aiProviderModel.findFirst({
          where: {
            modelKey,
            providerKey: model.providerKey,
            routeKey: null,
            status: 'active',
          },
          orderBy: { id: 'asc' },
        })
      : null)
  return provider
    ? { source: 'provider' as const, descriptors: provider.optionDescriptors }
    : { source: 'unknown' as const, descriptors: [] }
}

// Seed/discovery upserts. Callers implement source precedence: rows created
// or last written by the bootstrap seed (or with no source) may be updated
// from seed values, while rows from higher-confidence sources only receive
// fill-missing writes. Prisma returns loose JSON types; callers narrow them.

export async function findOrganization(key: string) {
  return db().aiOrganization.findFirst({ where: { key } })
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
  sourceKey: string | null
  verificationStatus: string
  logoKey: string | null
  lastVerifiedAt: bigint | null
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return db().aiOrganization.upsert({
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
  sourceKey: string | null
  updatedAt: bigint
  createdAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return db().aiProvider.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function findModelRow(key: string) {
  return db().aiModel.findFirst({ where: { key } })
}

export async function upsertModelFamilyByKey(data: {
  id: string
  key: string
  name: string
  developerOrgKey: string | null
  sourceKey: string | null
  createdAt: bigint
  updatedAt: bigint
}) {
  return db().aiModelFamily.upsert({
    where: { key: data.key },
    create: data,
    update: {},
  })
}

export async function upsertModelByKey(data: {
  id: string
  key: string
  name: string
  providerKey: string
  iconKey: string | null
  aliases: string[]
  familyKey: string | null
  description?: string | null
  knowledgeCutoff?: string | null
  openWeights?: boolean | null
  lastUpdatedAt?: bigint | null
  upstreamModelId: string | null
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
  return db().aiModel.upsert({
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
  effortInModelId?: boolean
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
  return db().aiHarness.upsert({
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
  sourceKey: string | null
  createdAt: bigint
  updatedAt: bigint
}) {
  // Updates exclude immutable identity/creation fields.
  const update: Record<string, unknown> = { ...data }
  delete update['id']
  delete update['createdAt']
  return db().aiRoute.upsert({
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
  return db().aiHarnessRoute.upsert({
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

function harnessModelConflictMessage(
  identity: {
    harnessKey: string
    routeIdentity: string
    rawModelIdentifier: string
  },
  existingModelKey: string | undefined,
  incomingModelKey: string
): string {
  return `Conflicting harness model identity: harness ${identity.harnessKey}, route ${identity.routeIdentity || '(none)'}, raw model identifier ${identity.rawModelIdentifier} is bound to ${existingModelKey ?? '(none)'}, not ${incomingModelKey}`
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
  impliedOptions?: Record<string, string>
  sourceKey: string | null
  lastVerifiedAt: bigint | null
  updatedAt: bigint
  createdAt: bigint
}) {
  const routeIdentity = data.routeKey ?? ''
  const identity = {
    harnessKey: data.harnessKey,
    routeIdentity,
    rawModelIdentifier: data.rawModelIdentifier,
  }
  const existing = await db().aiHarnessModel.findUnique({
    where: { harnessKey_routeIdentity_rawModelIdentifier: identity },
  })
  const source = existing?.sourceKey
    ? await findCatalogSource(existing.sourceKey)
    : null
  const incomingSource = data.sourceKey
    ? await findCatalogSource(data.sourceKey)
    : null
  const merged = mergeCatalogEntity({
    existing,
    incoming: data,
    existingSource: existing?.sourceKey,
    existingSourcePriority: source?.priority,
    incomingSource: data.sourceKey,
    incomingSourcePriority: incomingSource?.priority,
    identityFields: mayRetargetHarnessRow({
      incomingSource: data.sourceKey,
      incomingSourcePriority: incomingSource?.priority,
      existingSource: existing?.sourceKey,
      existingSourcePriority: source?.priority,
    })
      ? []
      : ['modelKey'],
  })
  if (merged.result === 'conflicted')
    throw new Error(
      harnessModelConflictMessage(identity, existing?.modelKey, data.modelKey)
    )
  data = merged.data
  const row = await db().aiHarnessModel.upsert({
    where: {
      harnessKey_routeIdentity_rawModelIdentifier: {
        harnessKey: data.harnessKey,
        routeIdentity,
        rawModelIdentifier: data.rawModelIdentifier,
      },
    },
    create: {
      ...data,
      routeIdentity,
      optionDescriptors: data.optionDescriptors ?? [],
      impliedOptions: data.impliedOptions ?? {},
    },
    update: {
      // Retarget only a row that was read and allowed to move. A row created
      // since the read keeps its model, and the check below reports it.
      ...(existing ? { modelKey: data.modelKey } : {}),
      displayName: data.displayName,
      status: data.status,
      optionDescriptors: data.optionDescriptors ?? [],
      ...(data.impliedOptions !== undefined
        ? { impliedOptions: data.impliedOptions }
        : {}),
      sourceKey: data.sourceKey,
      lastVerifiedAt: data.lastVerifiedAt,
      updatedAt: data.updatedAt,
    },
  })
  if (row.modelKey !== data.modelKey)
    throw new Error(
      harnessModelConflictMessage(identity, row.modelKey, data.modelKey)
    )
  return row
}

function aliasConflictMessage(
  identity: {
    scope: string
    harnessIdentity: string
    routeIdentity: string
    alias: string
  },
  existingModelKey: string | undefined,
  incomingModelKey: string
): string {
  return `Conflicting catalogue alias target: ${identity.scope} alias ${identity.alias} (harness ${identity.harnessIdentity || '(none)'}, route ${identity.routeIdentity || '(none)'}) points to ${existingModelKey ?? '(none)'}, not ${incomingModelKey}`
}

export async function upsertModelAliasRecord(data: {
  id: string
  modelKey: string
  alias: string
  scope: string
  tenantId?: string | null
  harnessKey: string | null
  routeKey: string | null
  sourceKey: string | null
  createdAt: bigint
  lastSeenAt: bigint
}) {
  const tenantId = data.tenantId ?? null
  if (
    (data.scope === 'global' &&
      (tenantId !== null ||
        data.harnessKey !== null ||
        data.routeKey !== null)) ||
    (data.scope === 'harness' && (tenantId !== null || !data.harnessKey)) ||
    (data.scope === 'tenant' &&
      (!tenantId || (data.routeKey !== null && !data.harnessKey))) ||
    !['global', 'harness', 'tenant'].includes(data.scope)
  )
    throw new Error('Invalid catalogue alias scope')
  const identity = {
    scope: data.scope,
    tenantIdentity: tenantId ?? '',
    harnessIdentity: data.harnessKey ?? '',
    routeIdentity: data.routeKey ?? '',
    alias: data.alias,
  }
  const where = {
    scope_tenantIdentity_harnessIdentity_routeIdentity_alias: identity,
  }
  const existing = await db().aiModelAlias.findUnique({ where })
  const source = existing?.sourceKey
    ? await findCatalogSource(existing.sourceKey)
    : null
  const incomingSource = data.sourceKey
    ? await findCatalogSource(data.sourceKey)
    : null
  const merged = mergeCatalogEntity({
    existing,
    incoming: data,
    existingSource: existing?.sourceKey,
    incomingSource: data.sourceKey,
    existingSourcePriority: source?.priority,
    incomingSourcePriority: incomingSource?.priority,
    identityFields:
      data.scope === 'harness' &&
      mayRetargetHarnessRow({
        incomingSource: data.sourceKey,
        incomingSourcePriority: incomingSource?.priority,
        existingSource: existing?.sourceKey,
        existingSourcePriority: source?.priority,
      })
        ? []
        : ['modelKey'],
  })
  if (merged.result === 'conflicted')
    throw new Error(
      aliasConflictMessage(identity, existing?.modelKey, data.modelKey)
    )
  const row = await db().aiModelAlias.upsert({
    where: {
      scope_tenantIdentity_harnessIdentity_routeIdentity_alias: identity,
    },
    create: { ...data, tenantId, ...identity },
    update: {
      // As for harness models: never move a row this call did not read.
      ...(existing ? { modelKey: merged.data.modelKey } : {}),
      sourceKey: merged.data.sourceKey,
      lastSeenAt: data.lastSeenAt,
    },
  })
  if (row.modelKey !== data.modelKey)
    throw new Error(aliasConflictMessage(identity, row.modelKey, data.modelKey))
  return row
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
  const where = {
    entityType_sourceKey_externalId: {
      entityType: data.entityType,
      sourceKey: data.sourceKey,
      externalId: data.externalId,
    },
  }
  const existing = await db().aiCatalogExternalRef.findUnique({ where })
  if (existing && existing.entityKey !== data.entityKey)
    throw new Error('Conflicting external catalogue identity')
  const row = await db().aiCatalogExternalRef.upsert({
    where,
    create: data,
    update: {
      lastSeenAt: data.lastSeenAt,
      externalUrl: existing?.externalUrl ?? data.externalUrl,
    },
  })
  if (row.entityKey !== data.entityKey)
    throw new Error('Conflicting external catalogue identity')
  return row
}

export async function upsertModelOrganizationLink(data: {
  id: string
  modelKey: string
  organizationKey: string
  role: string
  isPrimary: boolean
  createdAt: bigint
}) {
  const write = async () => {
    if (data.role === 'developer' && data.isPrimary)
      await db().aiModelOrganization.updateMany({
        where: {
          modelKey: data.modelKey,
          role: 'developer',
          isPrimary: true,
          NOT: { organizationKey: data.organizationKey },
        },
        data: { isPrimary: false },
      })
    const row = await db().aiModelOrganization.upsert({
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
    if (data.role === 'developer' && data.isPrimary)
      await db().aiModel.update({
        where: { key: data.modelKey },
        data: { developerOrgKey: data.organizationKey },
      })
    return row
  }
  return withCatalogTransaction(write)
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
  return db().aiCatalogSource.upsert({
    where: { key: data.key },
    create: data,
    update: { ...update, updatedAt: data.updatedAt },
  })
}

export async function findCatalogSource(key: string) {
  return db().aiCatalogSource.findUnique({ where: { key } })
}

export async function createSyncRun(data: {
  id: string
  sourceKey: string
  startedAt: bigint
}) {
  return db().aiCatalogSyncRun.create({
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
    entitiesUnchanged: number
    entitiesSkippedByPrecedence: number
    aliasesAdded: number
    conflicts: number
    failures: number
    errorSummary: string | null
  }
) {
  return db().aiCatalogSyncRun.update({ where: { id }, data: patch })
}

// Execution-time resolution. Lookup order per call site: exact canonical
// key -> harness-scoped alias -> global alias -> external reference.
// Fuzzy matching is never authoritative here; it may only suggest
// reconciliation candidates elsewhere.

export async function findAliasRecord(
  alias: string,
  scope: {
    tenantId?: string | null
    harnessKey?: string | null
    routeKey?: string | null
  } = {}
) {
  const candidates: {
    scope: string
    tenantIdentity: string
    harnessIdentity: string
    routeIdentity: string
    alias: string
  }[] = []
  for (const tenantIdentity of scope.tenantId ? [scope.tenantId, ''] : ['']) {
    const aliasScope = tenantIdentity ? 'tenant' : 'harness'
    if (scope.harnessKey) {
      if (scope.routeKey)
        candidates.push({
          scope: aliasScope,
          tenantIdentity,
          harnessIdentity: scope.harnessKey,
          routeIdentity: scope.routeKey,
          alias,
        })
      candidates.push({
        scope: aliasScope,
        tenantIdentity,
        harnessIdentity: scope.harnessKey,
        routeIdentity: '',
        alias,
      })
    }
    candidates.push({
      scope: tenantIdentity ? 'tenant' : 'global',
      tenantIdentity,
      harnessIdentity: '',
      routeIdentity: '',
      alias,
    })
  }
  for (const identity of candidates) {
    const row = await db().aiModelAlias.findUnique({
      where: {
        scope_tenantIdentity_harnessIdentity_routeIdentity_alias: identity,
      },
    })
    if (row) return row
  }
  return null
}

export async function findExternalRefRecord(
  sourceKey: string | null,
  externalId: string
) {
  const rows = await db().aiCatalogExternalRef.findMany({
    where: {
      entityType: 'model',
      externalId,
      ...(sourceKey ? { sourceKey } : {}),
    },
    distinct: ['entityKey'],
    take: 2,
  })
  return rows.length === 1 ? rows[0] : null
}

export async function findHarnessModelRecord(
  harnessKey: string,
  routeKey: string | null,
  rawModelIdentifier: string
) {
  return db().aiHarnessModel.findFirst({
    where: { harnessKey, routeKey, rawModelIdentifier },
  })
}

// Provider IDs are opaque and scoped to the serving provider and route.
export async function findProviderModelRecord(
  providerKey: string,
  routeKey: string | null,
  rawModelIdentifier: string
) {
  return db().aiProviderModel.findFirst({
    where: { providerKey, routeKey, rawModelIdentifier },
  })
}

// Bulk catalog sync helpers used by upstream source sync services (models.dev,
// OpenRouter) to diff in memory and batch-insert newly created rows while
// running individual updates only for changed rows.

const CREATE_MANY_CHUNK_SIZE = 1000

async function runChunked<T>(
  rows: readonly T[],
  fn: (chunk: T[]) => Promise<unknown>
): Promise<void> {
  for (let i = 0; i < rows.length; i += CREATE_MANY_CHUNK_SIZE) {
    await fn(rows.slice(i, i + CREATE_MANY_CHUNK_SIZE))
  }
}

export async function findAllCatalogSources() {
  return db().aiCatalogSource.findMany()
}

export async function updateCatalogSourceSyncState(
  key: string,
  patch: {
    etag?: string | null
    contentHash?: string | null
    lastCheckedAt?: bigint | null
    lastSyncAt?: bigint | null
    lastSuccessfulSyncAt?: bigint | null
    metadata?: Prisma.InputJsonValue | null
    updatedAt: bigint
  }
) {
  const { metadata, ...rest } = patch
  return db().aiCatalogSource.update({
    where: { key },
    data: {
      ...rest,
      ...(metadata !== undefined ? { metadata: metadata ?? undefined } : {}),
    },
  })
}

export async function findAllOrganizations() {
  return db().aiOrganization.findMany()
}

export async function createOrganizationsMany(
  rows: Prisma.AiOrganizationCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiOrganization.createMany({ data, skipDuplicates: true })
  )
}

const nonManualSourceFilter = () => ({
  OR: [{ sourceKey: null }, { sourceKey: { not: 'manual' } }],
})

export async function findOrganizationsWithoutLogo() {
  return db().aiOrganization.findMany({
    where: {
      logoKey: null,
      ...nonManualSourceFilter(),
    },
    select: {
      key: true,
      logoKey: true,
      sourceKey: true,
    },
  })
}

export async function updateOrganizationLogoIfNull(
  key: string,
  logoKey: string,
  updatedAt: bigint
): Promise<number> {
  const result = await db().aiOrganization.updateMany({
    where: {
      key,
      logoKey: null,
      ...nonManualSourceFilter(),
    },
    data: {
      logoKey,
      updatedAt,
    },
  })
  return result.count
}

export async function findProvidersWithoutIcon() {
  return db().aiProvider.findMany({
    where: {
      iconKey: null,
      ...nonManualSourceFilter(),
    },
    select: {
      key: true,
      iconKey: true,
      sourceKey: true,
    },
  })
}

export async function updateProviderIconIfNull(
  key: string,
  iconKey: string,
  updatedAt: bigint
): Promise<number> {
  const result = await db().aiProvider.updateMany({
    where: {
      key,
      iconKey: null,
      ...nonManualSourceFilter(),
    },
    data: {
      iconKey,
      updatedAt,
    },
  })
  return result.count
}

export async function findModelsWithoutIcon() {
  return db().aiModel.findMany({
    where: {
      iconKey: null,
      ...nonManualSourceFilter(),
    },
    select: {
      key: true,
      iconKey: true,
      developerOrgKey: true,
      sourceKey: true,
    },
  })
}

export async function updateModelIconIfNull(
  key: string,
  iconKey: string,
  updatedAt: bigint
): Promise<number> {
  const result = await db().aiModel.updateMany({
    where: {
      key,
      iconKey: null,
      ...nonManualSourceFilter(),
    },
    data: {
      iconKey,
      updatedAt,
    },
  })
  return result.count
}

export async function findAllProviders() {
  return db().aiProvider.findMany()
}

export async function createProvidersMany(
  rows: Prisma.AiProviderCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiProvider.createMany({ data, skipDuplicates: true })
  )
}

export async function findAllModelFamilies() {
  return db().aiModelFamily.findMany()
}

const MAX_MODEL_FAMILY_ANCESTOR_DEPTH = 5

/**
 * Loads ancestor family keys for `familyKey` in a single query, walking
 * `AiModelFamily.parentKey` at most 5 levels with cycle protection.
 * Returns `null` when `familyKey` has no row in `AiModelFamily`.
 */
export async function findModelFamilyAncestors(
  familyKey: string
): Promise<string[] | null> {
  const rows = await db().aiModelFamily.findMany({
    select: { key: true, parentKey: true },
  })
  const parentByKey = new Map<string, string | null>()
  for (const row of rows) {
    parentByKey.set(row.key.trim().toLowerCase(), row.parentKey)
  }
  const start = familyKey.trim().toLowerCase()
  if (!parentByKey.has(start)) return null
  const ancestors: string[] = []
  const seen = new Set<string>([start])
  let current = parentByKey.get(start) ?? null
  for (
    let depth = 0;
    depth < MAX_MODEL_FAMILY_ANCESTOR_DEPTH && current;
    depth += 1
  ) {
    const normalized = current.trim().toLowerCase()
    if (seen.has(normalized)) break
    seen.add(normalized)
    ancestors.push(normalized)
    current = parentByKey.get(normalized) ?? null
  }
  return ancestors
}

export async function createModelFamiliesMany(
  rows: Prisma.AiModelFamilyCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiModelFamily.createMany({ data, skipDuplicates: true })
  )
}

export async function updateModelFamilyByKey(
  key: string,
  data: {
    name: string
    developerOrgKey: string | null
    parentKey: string | null
    sourceKey: string | null
    updatedAt: bigint
  }
) {
  return db().aiModelFamily.update({
    where: { key },
    data,
  })
}

export async function findAllModels() {
  return db().aiModel.findMany()
}

export async function createModelsMany(rows: Prisma.AiModelCreateManyInput[]) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiModel.createMany({ data, skipDuplicates: true })
  )
}

export async function findAllExternalRefsBySource(
  entityType: string,
  sourceKey: string
) {
  return db().aiCatalogExternalRef.findMany({
    where: { entityType, sourceKey },
  })
}

export async function createExternalRefsMany(
  rows: Prisma.AiCatalogExternalRefCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiCatalogExternalRef.createMany({ data, skipDuplicates: true })
  )
}

export async function updateExternalRefById(
  id: string,
  patch: {
    externalUrl?: string | null
    lastSeenAt: bigint
  }
) {
  return db().aiCatalogExternalRef.update({
    where: { id },
    data: patch,
  })
}

export async function touchExternalRefsLastSeen(
  ids: string[],
  lastSeenAt: bigint
) {
  if (ids.length === 0) return
  await runChunked(ids, (chunk) =>
    db().aiCatalogExternalRef.updateMany({
      where: { id: { in: chunk } },
      data: { lastSeenAt },
    })
  )
}

export async function findAllProviderModels() {
  return db().aiProviderModel.findMany()
}

export async function createProviderModelsMany(
  rows: Prisma.AiProviderModelCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiProviderModel.createMany({ data, skipDuplicates: true })
  )
}

export async function updateProviderModelById(
  id: string,
  patch: {
    status: string
    optionDescriptors: Prisma.InputJsonValue
    metadata: Prisma.InputJsonValue | null
    sourceKey: string | null
    lastSeenAt: bigint
    updatedAt: bigint
  }
) {
  return db().aiProviderModel.update({
    where: { id },
    data: {
      status: patch.status,
      optionDescriptors: patch.optionDescriptors,
      metadata: patch.metadata ?? undefined,
      sourceKey: patch.sourceKey,
      lastSeenAt: patch.lastSeenAt,
      updatedAt: patch.updatedAt,
    },
  })
}

export async function findAllModelOrganizationLinks(role: string) {
  return db().aiModelOrganization.findMany({
    where: { role },
    select: { modelKey: true, organizationKey: true, isPrimary: true },
  })
}

export async function createModelOrganizationLinksMany(
  rows: Prisma.AiModelOrganizationCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiModelOrganization.createMany({ data, skipDuplicates: true })
  )
}

export async function ensureDirectRoute(
  providerKey: string,
  options?: {
    providerName?: string
    now?: bigint
    sourceKey?: string
  }
) {
  const key = `direct:${providerKey}`
  const existing = await db().aiRoute.findUnique({ where: { key } })
  if (existing) return existing

  const providerName =
    options?.providerName ??
    (
      await db().aiProvider.findUnique({
        where: { key: providerKey },
        select: { name: true },
      })
    )?.name ??
    providerKey
  const ts = options?.now ?? (toDbUnixSeconds(nowUnixSeconds()) as bigint)

  return db().aiRoute.upsert({
    where: { key },
    create: {
      id: generateId('aiRoute'),
      key,
      name: `${providerName} API`,
      kind: 'native',
      gatewayProviderKey: providerKey,
      status: 'active',
      sourceKey: options?.sourceKey ?? 'models-dev',
      createdAt: ts,
      updatedAt: ts,
    },
    update: {},
  })
}

export async function ensureGatewayRoute(
  routeKey: string,
  options: {
    name: string
    gatewayProviderKey: string
    now?: bigint
    sourceKey?: string
  }
) {
  const existing = await db().aiRoute.findUnique({ where: { key: routeKey } })
  if (existing) return existing
  const ts = options.now ?? (toDbUnixSeconds(nowUnixSeconds()) as bigint)
  return db().aiRoute.upsert({
    where: { key: routeKey },
    create: {
      id: generateId('aiRoute'),
      key: routeKey,
      name: options.name,
      kind: 'gateway',
      gatewayProviderKey: options.gatewayProviderKey,
      status: 'active',
      sourceKey: options.sourceKey ?? null,
      createdAt: ts,
      updatedAt: ts,
    },
    update: {},
  })
}

export async function findProviderModelsBySources(sourceKeys: string[]) {
  return db().aiProviderModel.findMany({
    where: { sourceKey: { in: sourceKeys } },
  })
}

export async function findOpenModelRoutePricingBySources(sourceKeys: string[]) {
  return db().aiModelRoutePricing.findMany({
    where: {
      effectiveTo: null,
      sourceKey: { in: sourceKeys },
    },
  })
}

/** Every row of these sources, open and closed. */
export async function findModelRoutePricingBySources(sourceKeys: string[]) {
  return db().aiModelRoutePricing.findMany({
    where: { sourceKey: { in: sourceKeys } },
    orderBy: [{ effectiveFrom: 'asc' }, { id: 'asc' }],
  })
}

export async function updateModelRoutePricingRates(
  id: string,
  rates: Pick<
    Prisma.AiModelRoutePricingUpdateManyMutationInput,
    | 'cacheWrite1hPerMillion'
    | 'webSearchPerRequest'
    | 'derivedRates'
    | 'pricingRules'
  >
) {
  await db().aiModelRoutePricing.updateMany({ where: { id }, data: rates })
}

export async function findHistoricalModelRoutePricingTriples(
  sourceKeys: string[]
) {
  return db().aiModelRoutePricing.findMany({
    where: { sourceKey: { in: sourceKeys } },
    select: {
      modelKey: true,
      routeKey: true,
      serviceTier: true,
    },
    distinct: ['modelKey', 'routeKey', 'serviceTier'],
  })
}

export async function closeModelRoutePricingRows(
  ids: string[],
  effectiveTo: bigint
) {
  if (ids.length === 0) return
  await runChunked(ids, (chunk) =>
    db().aiModelRoutePricing.updateMany({
      where: { id: { in: chunk }, effectiveTo: null },
      data: { effectiveTo },
    })
  )
}

export async function listOpenModelRoutePricing(modelKey: string) {
  return listOpenModelRoutePricingMany([modelKey])
}

export async function listOpenModelRoutePricingMany(modelKeys: string[]) {
  if (modelKeys.length === 0) return []
  return db().aiModelRoutePricing.findMany({
    where: {
      modelKey: { in: modelKeys },
      effectiveTo: null,
    },
    include: {
      route: { select: { key: true, name: true } },
      provider: { select: { key: true, name: true } },
    },
    orderBy: [{ routeKey: 'asc' }, { effectiveFrom: 'desc' }, { id: 'asc' }],
  })
}

export async function createModelRoutePricingMany(
  rows: Prisma.AiModelRoutePricingCreateManyInput[]
) {
  if (rows.length === 0) return
  await runChunked(rows, (data) =>
    db().aiModelRoutePricing.createMany({ data })
  )
}

export async function findModelFamilyByKey(key: string) {
  return db().aiModelFamily.findUnique({ where: { key } })
}

export async function updateModelManualFields(
  key: string,
  data: {
    name?: string
    description?: string | null
    lifecycle?: string
    deprecatedAt?: bigint | null
    metadata: Prisma.InputJsonValue
    updatedAt: bigint
  }
) {
  return db().aiModel.update({
    where: { key },
    data,
    include: MODEL_DETAIL_INCLUDE,
  })
}

export async function listCatalogSyncRuns(options: {
  sourceKey?: string
  limit: number
}) {
  return db().aiCatalogSyncRun.findMany({
    where: options.sourceKey ? { sourceKey: options.sourceKey } : undefined,
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: options.limit,
  })
}

export async function listCatalogSourcesOrdered() {
  return db().aiCatalogSource.findMany({
    orderBy: [{ priority: 'desc' }, { key: 'asc' }],
    include: {
      syncRuns: {
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        take: 1,
      },
    },
  })
}

export type OrganizationDeprecationRow = {
  modelKey: string
  modelName: string
  lifecycle: string
  deprecatedAt: bigint | null
  replacementModelKey: string | null
  replacementModelName: string | null
  executions30d: number
  lastUsedAt: bigint | null
  inRoutingPolicy: boolean
}

type RawDeprecationRow = {
  model_key: string
  model_name: string
  lifecycle: string
  deprecated_at: bigint | number | string | null
  replacement_model_key: string | null
  replacement_model_name: string | null
  executions_30d: number | bigint
  last_used_at: bigint | number | string | null
  in_routing_policy: boolean
}

function toNullableBigIntValue(
  value: bigint | number | string | null | undefined
): bigint | null {
  if (value === null || value === undefined) return null
  return typeof value === 'bigint' ? value : BigInt(value)
}

export async function listOrganizationDeprecations(
  tenantId: string,
  since30d: bigint,
  within30d: bigint
): Promise<OrganizationDeprecationRow[]> {
  const rows = await db().$queryRaw<RawDeprecationRow[]>(Prisma.sql`
    WITH recent_usage AS (
      SELECT
        e.canonical_model_key AS model_key,
        COUNT(*)::int AS executions_30d,
        MAX(e.created_at) AS last_used_at
      FROM projects_executions e
      WHERE e.tenant_id = ${tenantId}
        AND e.canonical_model_key IS NOT NULL
        AND e.created_at >= ${since30d}
      GROUP BY e.canonical_model_key
    ),
    policy_models AS (
      SELECT DISTINCT model_key
      FROM (
        SELECT jsonb_each_text(
          CASE
            WHEN jsonb_typeof(t.agent_routing_policy->'modelsByHarness') = 'object'
            THEN t.agent_routing_policy->'modelsByHarness'
            ELSE '{}'::jsonb
          END
        ) AS kv
        FROM projects_tenants t
        WHERE t.id = ${tenantId}
      ) mh
      CROSS JOIN LATERAL (SELECT (mh.kv).value AS model_key) m1
      WHERE length(btrim(m1.model_key)) > 0
      UNION
      SELECT DISTINCT route_item->>'model' AS model_key
      FROM projects_tenants t
      CROSS JOIN LATERAL jsonb_each(
        CASE
          WHEN jsonb_typeof(t.agent_routing_policy->'routesByRole') = 'object'
          THEN t.agent_routing_policy->'routesByRole'
          ELSE '{}'::jsonb
        END
      ) AS role_entry(role_name, routes_json)
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(role_entry.routes_json) = 'array'
          THEN role_entry.routes_json
          ELSE '[]'::jsonb
        END
      ) AS route_item
      WHERE t.id = ${tenantId}
        AND jsonb_typeof(route_item) = 'object'
        AND route_item->>'model' IS NOT NULL
        AND length(btrim(route_item->>'model')) > 0
    )
    SELECT
      m.key AS model_key,
      m.name AS model_name,
      m.lifecycle,
      m.deprecated_at,
      m.metadata->>'replacementModelKey' AS replacement_model_key,
      r.name AS replacement_model_name,
      COALESCE(u.executions_30d, 0)::int AS executions_30d,
      u.last_used_at,
      (p.model_key IS NOT NULL) AS in_routing_policy
    FROM projects_ai_models m
    LEFT JOIN recent_usage u ON u.model_key = m.key
    LEFT JOIN policy_models p ON p.model_key = m.key
    LEFT JOIN projects_ai_models r ON r.key = m.metadata->>'replacementModelKey'
    WHERE (u.model_key IS NOT NULL OR p.model_key IS NOT NULL)
      AND (
        m.lifecycle IN ('deprecated', 'retired')
        OR (m.deprecated_at IS NOT NULL AND m.deprecated_at <= ${within30d})
      )
    ORDER BY
      CASE WHEN m.lifecycle = 'retired' THEN 0 WHEN m.lifecycle = 'deprecated' THEN 1 ELSE 2 END,
      m.deprecated_at ASC NULLS LAST,
      COALESCE(u.executions_30d, 0) DESC,
      m.key ASC
  `)

  return rows.map((row) => ({
    modelKey: row.model_key,
    modelName: row.model_name,
    lifecycle: row.lifecycle,
    deprecatedAt: toNullableBigIntValue(row.deprecated_at),
    replacementModelKey: row.replacement_model_key,
    replacementModelName: row.replacement_model_name,
    executions30d: Number(row.executions_30d),
    lastUsedAt: toNullableBigIntValue(row.last_used_at),
    inRoutingPolicy: Boolean(row.in_routing_policy),
  }))
}
