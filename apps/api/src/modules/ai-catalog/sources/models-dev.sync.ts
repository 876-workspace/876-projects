import { createHash } from 'node:crypto'
import type { Prisma } from '../../../db/generated/prisma/client.js'
import { getLogger } from '../../../platform/logger.js'
import { generateId } from '../../../platform/ids.js'
import {
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../../platform/timestamps.js'
import {
  CATALOG_SOURCE_PRIORITIES,
  catalogSourcePriority,
  mergeCatalogEntity,
} from '../ai-catalog.merge.js'
import { reconcileExactObservations } from '../ai-catalog.reconciliation.js'
import * as repository from '../ai-catalog.repository.js'
import {
  fetchModelsDevCatalog,
  parseModelsDevCatalog,
  type ModelsDevParseFailure,
} from './models-dev.js'
import {
  MODELS_DEV_SOURCE_KEY,
  mapModelsDevCatalog,
  type ExistingModelIdentity,
  type MappedModelsDevCatalog,
  type ModelsDevMappingConflict,
} from './models-dev.mapping.js'
import { loadModelsDevSnapshot } from './models-dev.snapshot.js'
import { syncListPrices } from './pricing.js'

const log = getLogger('ai-catalog-models-dev-sync')

const MAX_REPORTED_ITEMS = 20

export type EntitySyncCounts = {
  seen: number
  created: number
  updated: number
  unchanged: number
  skippedByPrecedence: number
  conflicted: number
}

export type ModelsDevSyncSummary = {
  source: typeof MODELS_DEV_SOURCE_KEY
  status: 'succeeded' | 'not-modified' | 'failed'
  origin: 'live' | 'snapshot' | 'inline'
  runId: string | null
  apply: boolean
  etag: string | null
  contentHash: string | null
  counts: {
    organizations: EntitySyncCounts
    providers: EntitySyncCounts
    families: EntitySyncCounts
    models: EntitySyncCounts
    externalRefs: EntitySyncCounts
    providerModels: EntitySyncCounts
  }
  aliasesAdded: number
  unmatchedOfferings: number
  conflictsCount: number
  conflicts: ModelsDevMappingConflict[]
  failuresCount: number
  failures: ModelsDevParseFailure[]
  reconciledObservations: number
  error: string | null
  durationMs: number
}

export type SyncModelsDevCatalogOptions = {
  apply?: boolean
  body?: unknown
  etag?: string | null
  fetcher?: typeof fetch
  loadSnapshot?: () => Promise<unknown>
  skipDatabaseReads?: boolean
  url?: string
  onMapped?: (mapped: MappedModelsDevCatalog) => void
}

function emptyCounts(): EntitySyncCounts {
  return {
    seen: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    skippedByPrecedence: 0,
    conflicted: 0,
  }
}

function emptySummary(
  apply: boolean,
  origin: 'live' | 'snapshot' | 'inline',
  runId: string | null
): ModelsDevSyncSummary {
  return {
    source: MODELS_DEV_SOURCE_KEY,
    status: 'succeeded',
    origin,
    runId,
    apply,
    etag: null,
    contentHash: null,
    counts: {
      organizations: emptyCounts(),
      providers: emptyCounts(),
      families: emptyCounts(),
      models: emptyCounts(),
      externalRefs: emptyCounts(),
      providerModels: emptyCounts(),
    },
    aliasesAdded: 0,
    unmatchedOfferings: 0,
    conflictsCount: 0,
    conflicts: [],
    failuresCount: 0,
    failures: [],
    reconciledObservations: 0,
    error: null,
    durationMs: 0,
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function formatRunErrorSummary(
  conflicts: readonly ModelsDevMappingConflict[],
  failures: readonly ModelsDevParseFailure[]
): string | null {
  const parts: string[] = []
  if (failures.length > 0) {
    const sample = failures
      .slice(0, MAX_REPORTED_ITEMS)
      .map((f) => `${f.entityType}:${f.id} (${f.reason})`)
      .join('; ')
    parts.push(`Failures (${failures.length}): ${sample}`)
  }
  if (conflicts.length > 0) {
    const sample = conflicts
      .slice(0, MAX_REPORTED_ITEMS)
      .map((c) => `${c.incomingId} vs ${c.existingKey} -> ${c.assignedKey}`)
      .join('; ')
    parts.push(`Conflicts (${conflicts.length}): ${sample}`)
  }
  return parts.length > 0 ? parts.join(' | ') : null
}

function sumCounts(
  summary: ModelsDevSyncSummary,
  field: keyof EntitySyncCounts
): number {
  const c = summary.counts
  return (
    c.organizations[field] +
    c.providers[field] +
    c.families[field] +
    c.models[field] +
    c.externalRefs[field] +
    c.providerModels[field]
  )
}

async function reconcileAllExactObservations(): Promise<number> {
  let totalResolved = 0
  let cursor: string | undefined
  for (;;) {
    const page = await reconcileExactObservations(200, cursor)
    totalResolved += page.resolved
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  return totalResolved
}

export async function syncModelsDevCatalog(
  options: SyncModelsDevCatalogOptions = {}
): Promise<ModelsDevSyncSummary> {
  const startedMs = Date.now()
  const apply = options.apply ?? true
  const skipDatabaseReads = !apply && (options.skipDatabaseReads ?? false)
  const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
  const runId = apply ? generateId('aiCatalogSyncRun') : null
  const summary = emptySummary(
    apply,
    options.body !== undefined ? 'inline' : 'live',
    runId
  )

  let storedSource: Awaited<ReturnType<typeof repository.findCatalogSource>> =
    null

  if (apply) {
    storedSource = await repository.ensureCatalogSource({
      id: generateId('aiCatalogSource'),
      key: MODELS_DEV_SOURCE_KEY,
      name: 'models.dev',
      type: 'aggregator',
      enabled: true,
      priority: CATALOG_SOURCE_PRIORITIES['models-dev'],
      createdAt: now,
      updatedAt: now,
    })
    await repository.createSyncRun({
      id: runId!,
      sourceKey: MODELS_DEV_SOURCE_KEY,
      startedAt: now,
    })
  } else if (!skipDatabaseReads) {
    storedSource = await repository.findCatalogSource(MODELS_DEV_SOURCE_KEY)
  }

  let body: unknown = options.body
  let etag: string | null = options.etag ?? null
  let contentHash: string | null = null
  let origin: 'live' | 'snapshot' | 'inline' =
    options.body !== undefined ? 'inline' : 'live'
  let snapshotGeneratedAt: string | null = null

  try {
    if (body === undefined) {
      const storedEtag = options.etag ?? storedSource?.etag ?? null
      try {
        const fetched = await fetchModelsDevCatalog({
          etag: storedEtag,
          fetcher: options.fetcher,
          url: options.url,
        })
        if (apply) {
          await repository.updateCatalogSourceSyncState(MODELS_DEV_SOURCE_KEY, {
            lastCheckedAt: now,
            updatedAt: now,
          })
        }

        if (fetched.status === 'not-modified') {
          summary.status = 'not-modified'
          summary.etag = storedEtag
          summary.contentHash = storedSource?.contentHash ?? null
          summary.durationMs = Date.now() - startedMs
          if (apply && runId) {
            await repository.finishSyncRun(runId, {
              completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
              status: 'succeeded',
              entitiesSeen: 0,
              entitiesCreated: 0,
              entitiesUpdated: 0,
              entitiesUnchanged: 0,
              entitiesSkippedByPrecedence: 0,
              aliasesAdded: 0,
              conflicts: 0,
              failures: 0,
              errorSummary: 'not-modified',
            })
          }
          return summary
        }

        etag = fetched.etag
        contentHash = fetched.contentHash
        if (
          storedSource?.contentHash &&
          storedSource.contentHash === fetched.contentHash
        ) {
          if (apply && fetched.etag !== storedSource.etag) {
            await repository.updateCatalogSourceSyncState(
              MODELS_DEV_SOURCE_KEY,
              {
                etag: fetched.etag,
                lastCheckedAt: now,
                updatedAt: now,
              }
            )
          }
          summary.status = 'not-modified'
          summary.etag = etag
          summary.contentHash = contentHash
          summary.durationMs = Date.now() - startedMs
          if (apply && runId) {
            await repository.finishSyncRun(runId, {
              completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
              status: 'succeeded',
              entitiesSeen: 0,
              entitiesCreated: 0,
              entitiesUpdated: 0,
              entitiesUnchanged: 0,
              entitiesSkippedByPrecedence: 0,
              aliasesAdded: 0,
              conflicts: 0,
              failures: 0,
              errorSummary: 'not-modified',
            })
          }
          return summary
        }

        body = fetched.body
      } catch (fetchError) {
        const message =
          fetchError instanceof Error ? fetchError.message : String(fetchError)
        if (apply) {
          await repository.updateCatalogSourceSyncState(MODELS_DEV_SOURCE_KEY, {
            lastCheckedAt: now,
            updatedAt: now,
          })
        }
        if (storedSource?.lastSuccessfulSyncAt != null) {
          log.error(
            { err: fetchError },
            'ai_catalog_models_dev_fetch_failed_after_prior_success'
          )
          summary.status = 'failed'
          summary.failuresCount = 1
          summary.error = message
          summary.durationMs = Date.now() - startedMs
          if (apply && runId) {
            await repository.finishSyncRun(runId, {
              completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
              status: 'failed',
              entitiesSeen: 0,
              entitiesCreated: 0,
              entitiesUpdated: 0,
              entitiesUnchanged: 0,
              entitiesSkippedByPrecedence: 0,
              aliasesAdded: 0,
              conflicts: 0,
              failures: 1,
              errorSummary: message,
            })
          }
          return summary
        }

        log.warn(
          { err: fetchError },
          'ai_catalog_models_dev_fetch_failed_using_snapshot'
        )
        const loadSnapshot = options.loadSnapshot ?? loadModelsDevSnapshot
        body = await loadSnapshot()
        origin = 'snapshot'
        etag = null
        contentHash = hashJson(body)
        if (isPlainRecord(body) && typeof body['generatedAt'] === 'string') {
          snapshotGeneratedAt = body['generatedAt']
        }
      }
    } else {
      contentHash = hashJson(body)
      if (apply) {
        await repository.updateCatalogSourceSyncState(MODELS_DEV_SOURCE_KEY, {
          lastCheckedAt: now,
          updatedAt: now,
        })
      }
    }

    summary.origin = origin
    summary.etag = etag
    summary.contentHash = contentHash

    const parsed = parseModelsDevCatalog(body)
    summary.failuresCount = parsed.failures.length
    summary.failures = parsed.failures.slice(0, MAX_REPORTED_ITEMS)

    const runApply = async () => {
      const [
        allSources,
        allOrgs,
        allProviders,
        allFamilies,
        allModels,
        allExternalRefs,
        allProviderModels,
        allDevLinks,
      ] = skipDatabaseReads
        ? ([
            [] as Awaited<ReturnType<typeof repository.findAllCatalogSources>>,
            [] as Awaited<ReturnType<typeof repository.findAllOrganizations>>,
            [] as Awaited<ReturnType<typeof repository.findAllProviders>>,
            [] as Awaited<ReturnType<typeof repository.findAllModelFamilies>>,
            [] as Awaited<ReturnType<typeof repository.findAllModels>>,
            [] as Awaited<
              ReturnType<typeof repository.findAllExternalRefsBySource>
            >,
            [] as Awaited<ReturnType<typeof repository.findAllProviderModels>>,
            [] as Awaited<
              ReturnType<typeof repository.findAllModelOrganizationLinks>
            >,
          ] as const)
        : await Promise.all([
            repository.findAllCatalogSources(),
            repository.findAllOrganizations(),
            repository.findAllProviders(),
            repository.findAllModelFamilies(),
            repository.findAllModels(),
            repository.findAllExternalRefsBySource(
              'model',
              MODELS_DEV_SOURCE_KEY
            ),
            repository.findAllProviderModels(),
            repository.findAllModelOrganizationLinks('developer'),
          ])

      const sourcePriorities = new Map<string, number>()
      for (const s of allSources) sourcePriorities.set(s.key, s.priority)
      const priorityOf = (sourceKey: string | null | undefined): number =>
        (sourceKey ? sourcePriorities.get(sourceKey) : undefined) ??
        catalogSourcePriority(sourceKey)

      const existingOrgs = new Map(allOrgs.map((row) => [row.key, row]))
      const existingProviders = new Map(
        allProviders.map((row) => [row.key, row])
      )
      const existingFamilies = new Map(allFamilies.map((row) => [row.key, row]))
      const existingModels = new Map(allModels.map((row) => [row.key, row]))
      const existingExternalRefs = new Map(
        allExternalRefs.map((row) => [row.externalId, row])
      )
      const existingProviderModels = new Map(
        allProviderModels.map((row) => [
          `${row.providerKey}\0${row.routeIdentity}\0${row.rawModelIdentifier}`,
          row,
        ])
      )
      const existingDevLinks = new Set(
        allDevLinks.map((row) => `${row.modelKey}\0${row.organizationKey}`)
      )

      const existingModelIdentities = new Map<string, ExistingModelIdentity>()
      for (const row of allModels) {
        existingModelIdentities.set(row.key, {
          key: row.key,
          developerOrgKey: row.developerOrgKey,
          providerKey: row.providerKey,
        })
      }

      const mapped = mapModelsDevCatalog(parsed, {
        existingModelsByKey: existingModelIdentities,
      })
      options.onMapped?.(mapped)

      const allConflicts: ModelsDevMappingConflict[] = [...mapped.conflicts]
      summary.unmatchedOfferings = mapped.unmatchedOfferings

      // 1. Organizations (developers)
      const orgsToCreate: Prisma.AiOrganizationCreateManyInput[] = []
      const orgsToUpdate: Parameters<
        typeof repository.upsertOrganizationByKey
      >[0][] = []
      summary.counts.organizations.seen = mapped.organizations.length

      for (const org of mapped.organizations) {
        const existing = existingOrgs.get(org.key) ?? null
        const incoming = {
          id: existing?.id ?? generateId('aiOrganization'),
          key: org.key,
          name: org.name,
          legalName: existing?.legalName ?? null,
          type: org.type as string,
          status: org.status as string,
          websiteUrl: existing?.websiteUrl ?? null,
          documentationUrl: existing?.documentationUrl ?? null,
          description: existing?.description ?? null,
          countryCode: existing?.countryCode ?? null,
          sourceKey: org.sourceKey as string | null,
          verificationStatus: org.verificationStatus as string,
          logoKey: existing?.logoKey ?? null,
          lastVerifiedAt: existing?.lastVerifiedAt ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }
        const merged = mergeCatalogEntity({
          existing,
          incoming,
          existingSource: existing?.sourceKey,
          existingSourcePriority: existing
            ? priorityOf(existing.sourceKey)
            : undefined,
          incomingSource: MODELS_DEV_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES['models-dev'],
        })
        if (merged.result === 'created') {
          summary.counts.organizations.created += 1
          orgsToCreate.push(merged.data)
        } else if (merged.result === 'updated') {
          summary.counts.organizations.updated += 1
          orgsToUpdate.push(merged.data)
        } else if (merged.result === 'skipped-by-precedence') {
          summary.counts.organizations.skippedByPrecedence += 1
        } else if (merged.result === 'conflicted') {
          summary.counts.organizations.conflicted += 1
        } else {
          summary.counts.organizations.unchanged += 1
        }
      }

      if (apply) {
        await repository.createOrganizationsMany(orgsToCreate)
        for (const row of orgsToUpdate) {
          await repository.upsertOrganizationByKey(row)
        }
      }

      // 2. Providers
      const providersToCreate: Prisma.AiProviderCreateManyInput[] = []
      const providersToUpdate: Parameters<
        typeof repository.upsertProviderByKey
      >[0][] = []
      summary.counts.providers.seen = mapped.providers.length

      for (const provider of mapped.providers) {
        const existing = existingProviders.get(provider.key) ?? null
        const incoming = {
          id: existing?.id ?? generateId('aiProvider'),
          key: provider.key,
          name: provider.name,
          iconKey: existing?.iconKey ?? null,
          organizationKey: provider.organizationKey,
          websiteUrl: existing?.websiteUrl ?? null,
          documentationUrl: provider.documentationUrl,
          sourceKey: provider.sourceKey as string | null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }
        const merged = mergeCatalogEntity({
          existing,
          incoming,
          existingSource: existing?.sourceKey,
          existingSourcePriority: existing
            ? priorityOf(existing.sourceKey)
            : undefined,
          incomingSource: MODELS_DEV_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES['models-dev'],
        })
        if (merged.result === 'created') {
          summary.counts.providers.created += 1
          providersToCreate.push(merged.data)
        } else if (merged.result === 'updated') {
          summary.counts.providers.updated += 1
          providersToUpdate.push(merged.data)
        } else if (merged.result === 'skipped-by-precedence') {
          summary.counts.providers.skippedByPrecedence += 1
        } else if (merged.result === 'conflicted') {
          summary.counts.providers.conflicted += 1
        } else {
          summary.counts.providers.unchanged += 1
        }
      }

      if (apply) {
        await repository.createProvidersMany(providersToCreate)
        for (const row of providersToUpdate) {
          await repository.upsertProviderByKey(row)
        }
      }

      // 3. Model families (parents first, then children; manual rows untouched)
      const parentFamiliesToCreate: Prisma.AiModelFamilyCreateManyInput[] = []
      const childFamiliesToCreate: Prisma.AiModelFamilyCreateManyInput[] = []
      const parentFamiliesToUpdate: {
        key: string
        name: string
        developerOrgKey: string | null
        parentKey: string | null
        sourceKey: string | null
        updatedAt: bigint
      }[] = []
      const childFamiliesToUpdate: typeof parentFamiliesToUpdate = []
      summary.counts.families.seen = mapped.families.length

      for (const family of mapped.families) {
        const existing = existingFamilies.get(family.key) ?? null
        if (existing?.sourceKey === 'manual') {
          summary.counts.families.skippedByPrecedence += 1
          continue
        }
        const incoming = {
          id: existing?.id ?? generateId('aiModelFamily'),
          key: family.key,
          name: family.name,
          developerOrgKey: family.developerOrgKey as string | null,
          parentKey: family.parentKey,
          sourceKey: family.sourceKey as string | null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }
        const merged = mergeCatalogEntity({
          existing,
          incoming,
          existingSource: existing?.sourceKey,
          existingSourcePriority: existing
            ? priorityOf(existing.sourceKey)
            : undefined,
          incomingSource: MODELS_DEV_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES['models-dev'],
        })
        const isParent = merged.data.parentKey === null
        if (merged.result === 'created') {
          summary.counts.families.created += 1
          if (isParent) parentFamiliesToCreate.push(merged.data)
          else childFamiliesToCreate.push(merged.data)
        } else if (merged.result === 'updated') {
          summary.counts.families.updated += 1
          const patch = {
            key: merged.data.key,
            name: merged.data.name,
            developerOrgKey: merged.data.developerOrgKey,
            parentKey: merged.data.parentKey,
            sourceKey: merged.data.sourceKey,
            updatedAt: merged.data.updatedAt,
          }
          if (isParent) parentFamiliesToUpdate.push(patch)
          else childFamiliesToUpdate.push(patch)
        } else if (merged.result === 'skipped-by-precedence') {
          summary.counts.families.skippedByPrecedence += 1
        } else if (merged.result === 'conflicted') {
          summary.counts.families.conflicted += 1
        } else {
          summary.counts.families.unchanged += 1
        }
      }

      if (apply) {
        await repository.createModelFamiliesMany(parentFamiliesToCreate)
        for (const row of parentFamiliesToUpdate) {
          await repository.updateModelFamilyByKey(row.key, row)
        }
        await repository.createModelFamiliesMany(childFamiliesToCreate)
        for (const row of childFamiliesToUpdate) {
          await repository.updateModelFamilyByKey(row.key, row)
        }
      }

      // 4. Models (+ primary developer AiModelOrganization links)
      const modelsToCreate: Prisma.AiModelCreateManyInput[] = []
      const modelsToUpdate: Parameters<
        typeof repository.upsertModelByKey
      >[0][] = []
      const devLinksToCreate: Prisma.AiModelOrganizationCreateManyInput[] = []
      const activeModelKeys = new Set<string>()
      summary.counts.models.seen = mapped.models.length

      for (const model of mapped.models) {
        const existing = existingModels.get(model.key) ?? null
        const existingMeta = isPlainRecord(existing?.metadata)
          ? existing.metadata
          : null
        const nextMeta =
          model.metadata !== null
            ? { ...(existingMeta ?? {}), ...model.metadata }
            : existingMeta

        const incoming = {
          id: existing?.id ?? generateId('aiModel'),
          key: model.key,
          name: model.name,
          providerKey: model.providerKey,
          iconKey: existing?.iconKey ?? null,
          aliases: existing?.aliases ?? [],
          familyKey: model.familyKey,
          description: model.description,
          knowledgeCutoff: model.knowledgeCutoff,
          openWeights: model.openWeights,
          lastUpdatedAt: model.lastUpdatedAt,
          upstreamModelId: model.upstreamModelId as string | null,
          developerOrgKey: model.developerOrgKey as string | null,
          lifecycle: model.lifecycle as string,
          recordClass: model.recordClass as string,
          verificationStatus: model.verificationStatus as string,
          capabilities: model.capabilities as unknown,
          contextWindow: model.contextWindow,
          maxOutputTokens: model.maxOutputTokens,
          releasedAt: model.releasedAt,
          deprecatedAt: existing?.deprecatedAt ?? null,
          documentationUrl: existing?.documentationUrl ?? null,
          sourceKey: model.sourceKey as string | null,
          firstSeenAt: existing?.firstSeenAt ?? now,
          lastSeenAt: now,
          lastVerifiedAt: existing?.lastVerifiedAt ?? null,
          metadata: nextMeta as unknown,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }

        const merged = mergeCatalogEntity({
          existing,
          incoming,
          existingSource: existing?.sourceKey,
          existingSourcePriority: existing
            ? priorityOf(existing.sourceKey)
            : undefined,
          incomingSource: MODELS_DEV_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES['models-dev'],
          identityFields: ['providerKey'],
        })

        if (merged.result === 'conflicted') {
          summary.counts.models.conflicted += 1
          allConflicts.push({
            bareKey: model.key,
            incomingId: model.upstreamModelId,
            existingKey: existing?.key ?? model.key,
            existingDeveloper:
              existing?.developerOrgKey ?? existing?.providerKey ?? 'unknown',
            assignedKey: model.key,
            reason: `Model "${model.key}" belongs to provider "${existing?.providerKey ?? 'unknown'}", refusing to reassign to "${model.providerKey}".`,
          })
          continue
        }

        activeModelKeys.add(model.key)

        if (merged.result === 'created') {
          summary.counts.models.created += 1
          modelsToCreate.push({
            ...merged.data,
            capabilities:
              (merged.data.capabilities as Prisma.InputJsonValue | null) ??
              undefined,
            metadata:
              (merged.data.metadata as Prisma.InputJsonValue | null) ??
              undefined,
          })
        } else if (merged.result === 'updated') {
          summary.counts.models.updated += 1
          modelsToUpdate.push(merged.data)
        } else if (merged.result === 'skipped-by-precedence') {
          summary.counts.models.skippedByPrecedence += 1
        } else {
          summary.counts.models.unchanged += 1
        }

        const effectiveDeveloper = merged.data.developerOrgKey
        if (
          effectiveDeveloper &&
          !existingDevLinks.has(`${model.key}\0${effectiveDeveloper}`)
        ) {
          existingDevLinks.add(`${model.key}\0${effectiveDeveloper}`)
          devLinksToCreate.push({
            id: generateId('aiModelOrganization'),
            modelKey: model.key,
            organizationKey: effectiveDeveloper,
            role: 'developer',
            isPrimary: true,
            createdAt: now,
          })
        }
      }

      if (apply) {
        await repository.createModelsMany(modelsToCreate)
        for (const row of modelsToUpdate) {
          await repository.upsertModelByKey(row)
        }
        await repository.createModelOrganizationLinksMany(devLinksToCreate)
      }

      // 5. External references
      const externalRefsToCreate: Prisma.AiCatalogExternalRefCreateManyInput[] =
        []
      const externalRefsToUpdate: {
        id: string
        externalUrl: string | null
        lastSeenAt: bigint
      }[] = []
      const externalRefsToTouch: string[] = []
      summary.counts.externalRefs.seen = mapped.externalRefs.length

      for (const ref of mapped.externalRefs) {
        if (!activeModelKeys.has(ref.entityKey)) continue
        const existing = existingExternalRefs.get(ref.externalId) ?? null
        if (!existing) {
          summary.counts.externalRefs.created += 1
          externalRefsToCreate.push({
            id: generateId('aiCatalogExternalRef'),
            entityType: ref.entityType,
            entityKey: ref.entityKey,
            sourceKey: ref.sourceKey,
            externalId: ref.externalId,
            externalUrl: ref.externalUrl,
            firstSeenAt: now,
            lastSeenAt: now,
          })
        } else if (existing.entityKey !== ref.entityKey) {
          summary.counts.externalRefs.conflicted += 1
          allConflicts.push({
            bareKey: ref.entityKey,
            incomingId: ref.externalId,
            existingKey: existing.entityKey,
            existingDeveloper: 'unknown',
            assignedKey: ref.entityKey,
            reason: `External ref "${ref.externalId}" points to "${existing.entityKey}", cannot repoint to "${ref.entityKey}".`,
          })
        } else if (!existing.externalUrl && ref.externalUrl) {
          summary.counts.externalRefs.updated += 1
          externalRefsToUpdate.push({
            id: existing.id,
            externalUrl: ref.externalUrl,
            lastSeenAt: now,
          })
        } else {
          summary.counts.externalRefs.unchanged += 1
          externalRefsToTouch.push(existing.id)
        }
      }

      if (apply) {
        await repository.createExternalRefsMany(externalRefsToCreate)
        for (const row of externalRefsToUpdate) {
          await repository.updateExternalRefById(row.id, {
            externalUrl: row.externalUrl,
            lastSeenAt: row.lastSeenAt,
          })
        }
        await repository.touchExternalRefsLastSeen(externalRefsToTouch, now)
      }

      // 6. Provider models (offerings)
      const providerModelsToCreate: Prisma.AiProviderModelCreateManyInput[] = []
      const providerModelsToUpdate: {
        id: string
        status: string
        optionDescriptors: Prisma.InputJsonValue
        metadata: Prisma.InputJsonValue | null
        sourceKey: string | null
        lastSeenAt: bigint
        updatedAt: bigint
      }[] = []
      summary.counts.providerModels.seen = mapped.providerModels.length

      for (const offering of mapped.providerModels) {
        if (!activeModelKeys.has(offering.modelKey)) continue
        const identity = `${offering.providerKey}\0${offering.routeIdentity}\0${offering.rawModelIdentifier}`
        const existing = existingProviderModels.get(identity) ?? null
        const incoming = {
          id: existing?.id ?? generateId('aiProviderModel'),
          providerKey: offering.providerKey,
          modelKey: offering.modelKey,
          routeKey: offering.routeKey as string | null,
          routeIdentity: offering.routeIdentity as string,
          rawModelIdentifier: offering.rawModelIdentifier,
          status: offering.status as string,
          optionDescriptors: offering.optionDescriptors as unknown,
          sourceKey: offering.sourceKey as string | null,
          firstSeenAt: existing?.firstSeenAt ?? now,
          lastSeenAt: now,
          lastVerifiedAt: existing?.lastVerifiedAt ?? null,
          metadata: offering.metadata as unknown,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }

        const merged = mergeCatalogEntity({
          existing,
          incoming,
          existingSource: existing?.sourceKey,
          existingSourcePriority: existing
            ? priorityOf(existing.sourceKey)
            : undefined,
          incomingSource: MODELS_DEV_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES['models-dev'],
          identityFields: ['modelKey'],
        })

        if (merged.result === 'conflicted') {
          summary.counts.providerModels.conflicted += 1
          allConflicts.push({
            bareKey: offering.rawModelIdentifier,
            incomingId: `${offering.providerKey}/${offering.rawModelIdentifier}`,
            existingKey: existing?.modelKey ?? offering.modelKey,
            existingDeveloper: offering.providerKey,
            assignedKey: offering.modelKey,
            reason: `Provider offering "${offering.providerKey}/${offering.rawModelIdentifier}" is bound to "${existing?.modelKey ?? 'unknown'}", cannot rebind to "${offering.modelKey}".`,
          })
          continue
        }

        if (merged.result === 'created') {
          summary.counts.providerModels.created += 1
          providerModelsToCreate.push({
            ...merged.data,
            optionDescriptors: merged.data
              .optionDescriptors as unknown as Prisma.InputJsonValue,
            metadata:
              (merged.data
                .metadata as unknown as Prisma.InputJsonValue | null) ??
              undefined,
          })
        } else if (merged.result === 'updated') {
          summary.counts.providerModels.updated += 1
          providerModelsToUpdate.push({
            id: merged.data.id,
            status: merged.data.status,
            optionDescriptors: merged.data
              .optionDescriptors as unknown as Prisma.InputJsonValue,
            metadata:
              (merged.data
                .metadata as unknown as Prisma.InputJsonValue | null) ?? null,
            sourceKey: merged.data.sourceKey,
            lastSeenAt: now,
            updatedAt: now,
          })
        } else if (merged.result === 'skipped-by-precedence') {
          summary.counts.providerModels.skippedByPrecedence += 1
        } else {
          summary.counts.providerModels.unchanged += 1
        }
      }

      if (apply) {
        await repository.createProviderModelsMany(providerModelsToCreate)
        for (const row of providerModelsToUpdate) {
          await repository.updateProviderModelById(row.id, row)
        }

        await syncListPrices({ apply, now, sourceKey: MODELS_DEV_SOURCE_KEY })

        const existingSourceMeta = isPlainRecord(storedSource?.metadata)
          ? storedSource.metadata
          : {}
        const nextSourceMeta: Record<string, unknown> = {
          ...existingSourceMeta,
          origin,
          ...(snapshotGeneratedAt ? { snapshotGeneratedAt } : {}),
        }
        await repository.updateCatalogSourceSyncState(MODELS_DEV_SOURCE_KEY, {
          etag,
          contentHash,
          lastCheckedAt: now,
          lastSyncAt: now,
          lastSuccessfulSyncAt: now,
          metadata: nextSourceMeta as Prisma.InputJsonValue,
          updatedAt: now,
        })

        summary.reconciledObservations = await reconcileAllExactObservations()
      }

      summary.conflictsCount = allConflicts.length
      summary.conflicts = allConflicts.slice(0, MAX_REPORTED_ITEMS)
    }

    if (apply) {
      await repository.withCatalogTransaction(runApply)
    } else {
      await runApply()
    }

    summary.status = 'succeeded'
    summary.durationMs = Date.now() - startedMs

    if (apply && runId) {
      await repository.finishSyncRun(runId, {
        completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
        status: 'succeeded',
        entitiesSeen: sumCounts(summary, 'seen'),
        entitiesCreated: sumCounts(summary, 'created'),
        entitiesUpdated: sumCounts(summary, 'updated'),
        entitiesUnchanged: sumCounts(summary, 'unchanged'),
        entitiesSkippedByPrecedence: sumCounts(summary, 'skippedByPrecedence'),
        aliasesAdded: summary.aliasesAdded,
        conflicts: summary.conflictsCount,
        failures: summary.failuresCount,
        errorSummary: formatRunErrorSummary(
          summary.conflicts,
          summary.failures
        ),
      })
    }

    return summary
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log.error({ err: error }, 'ai_catalog_models_dev_sync_failed')
    summary.status = 'failed'
    summary.failuresCount += 1
    summary.error = message
    summary.durationMs = Date.now() - startedMs
    if (apply && runId) {
      await repository.finishSyncRun(runId, {
        completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
        status: 'failed',
        entitiesSeen: sumCounts(summary, 'seen'),
        entitiesCreated: sumCounts(summary, 'created'),
        entitiesUpdated: sumCounts(summary, 'updated'),
        entitiesUnchanged: sumCounts(summary, 'unchanged'),
        entitiesSkippedByPrecedence: sumCounts(summary, 'skippedByPrecedence'),
        aliasesAdded: summary.aliasesAdded,
        conflicts: summary.conflictsCount,
        failures: summary.failuresCount,
        errorSummary: message,
      })
    }
    return summary
  }
}
