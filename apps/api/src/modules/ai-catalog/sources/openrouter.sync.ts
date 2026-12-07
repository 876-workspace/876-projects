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
  applyManualOverrides,
  catalogSourcePriority,
  mergeCatalogEntity,
} from '../ai-catalog.merge.js'
import {
  reconcileAllExactObservations,
  type ExactReconciliationTotals,
} from '../ai-catalog.reconciliation.js'
import * as repository from '../ai-catalog.repository.js'
import { brandKey, type ExistingModelIdentity } from './models-dev.mapping.js'
import type { EntitySyncCounts } from './models-dev.sync.js'
import {
  fetchOpenRouterCatalog,
  parseOpenRouterCatalog,
  type OpenRouterParseFailure,
} from './openrouter.js'
import {
  OPENROUTER_PROVIDER_KEY,
  OPENROUTER_SOURCE_KEY,
  mapOpenRouterCatalog,
  type MappedOpenRouterCatalog,
  type OpenRouterMappingConflict,
  type OpenRouterResolutionCounts,
  type OpenRouterSkippedCounts,
} from './openrouter.mapping.js'

const log = getLogger('ai-catalog-openrouter-sync')

const MAX_REPORTED_ITEMS = 20

export type OpenRouterSyncSummary = {
  source: typeof OPENROUTER_SOURCE_KEY
  status: 'succeeded' | 'not-modified' | 'failed'
  origin: 'live' | 'inline'
  runId: string | null
  apply: boolean
  contentHash: string | null
  counts: {
    organizations: EntitySyncCounts
    providers: EntitySyncCounts
    models: EntitySyncCounts
    externalRefs: EntitySyncCounts
    providerModels: EntitySyncCounts
  }
  resolution: OpenRouterResolutionCounts
  skipped: OpenRouterSkippedCounts
  conflictsCount: number
  conflicts: OpenRouterMappingConflict[]
  failuresCount: number
  failures: OpenRouterParseFailure[]
  reconciledObservations: number
  reconciliation: ExactReconciliationTotals
  error: string | null
  durationMs: number
}

export type SyncOpenRouterCatalogOptions = {
  apply?: boolean
  body?: unknown
  fetcher?: typeof fetch
  skipDatabaseReads?: boolean
  url?: string
  onMapped?: (mapped: MappedOpenRouterCatalog) => void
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
  origin: 'live' | 'inline',
  runId: string | null
): OpenRouterSyncSummary {
  return {
    source: OPENROUTER_SOURCE_KEY,
    status: 'succeeded',
    origin,
    runId,
    apply,
    contentHash: null,
    counts: {
      organizations: emptyCounts(),
      providers: emptyCounts(),
      models: emptyCounts(),
      externalRefs: emptyCounts(),
      providerModels: emptyCounts(),
    },
    resolution: {
      byProviderModel: 0,
      byExternalRef: 0,
      byHuggingFace: 0,
      byNormalizedKey: 0,
      created: 0,
    },
    skipped: {
      rollingAlias: 0,
      batchVariant: 0,
      freeVariantAliased: 0,
      freeVariantUnmatched: 0,
    },
    conflictsCount: 0,
    conflicts: [],
    failuresCount: 0,
    failures: [],
    reconciledObservations: 0,
    reconciliation: { examined: 0, resolved: 0, executionsUpdated: 0 },
    error: null,
    durationMs: 0,
  }
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function formatRunErrorSummary(
  conflicts: readonly OpenRouterMappingConflict[],
  failures: readonly OpenRouterParseFailure[]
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
  summary: OpenRouterSyncSummary,
  field: keyof EntitySyncCounts
): number {
  const c = summary.counts
  return (
    c.organizations[field] +
    c.providers[field] +
    c.models[field] +
    c.externalRefs[field] +
    c.providerModels[field]
  )
}

export async function syncOpenRouterCatalog(
  options: SyncOpenRouterCatalogOptions = {}
): Promise<OpenRouterSyncSummary> {
  const startedMs = Date.now()
  const apply = options.apply ?? true
  const skipDatabaseReads = !apply && (options.skipDatabaseReads ?? false)
  const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
  const runId = apply ? generateId('aiCatalogSyncRun') : null
  const origin: 'live' | 'inline' =
    options.body !== undefined ? 'inline' : 'live'
  const summary = emptySummary(apply, origin, runId)

  let storedSource: Awaited<ReturnType<typeof repository.findCatalogSource>> =
    null

  if (apply) {
    storedSource = await repository.ensureCatalogSource({
      id: generateId('aiCatalogSource'),
      key: OPENROUTER_SOURCE_KEY,
      name: 'OpenRouter',
      type: 'aggregator',
      enabled: true,
      priority: CATALOG_SOURCE_PRIORITIES.openrouter,
      createdAt: now,
      updatedAt: now,
    })
    await repository.createSyncRun({
      id: runId!,
      sourceKey: OPENROUTER_SOURCE_KEY,
      startedAt: now,
    })
  } else if (!skipDatabaseReads) {
    storedSource = await repository.findCatalogSource(OPENROUTER_SOURCE_KEY)
  }

  let body: unknown = options.body
  let contentHash: string | null = null

  try {
    if (body === undefined) {
      const fetched = await fetchOpenRouterCatalog({
        fetcher: options.fetcher,
        url: options.url,
      })
      if (apply) {
        await repository.updateCatalogSourceSyncState(OPENROUTER_SOURCE_KEY, {
          lastCheckedAt: now,
          updatedAt: now,
        })
      }

      contentHash = fetched.contentHash
      if (
        storedSource?.contentHash &&
        storedSource.contentHash === fetched.contentHash
      ) {
        summary.status = 'not-modified'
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
    } else {
      contentHash = hashJson(body)
      if (apply) {
        await repository.updateCatalogSourceSyncState(OPENROUTER_SOURCE_KEY, {
          lastCheckedAt: now,
          updatedAt: now,
        })
      }
    }

    summary.contentHash = contentHash

    const parsed = parseOpenRouterCatalog(body)
    summary.failuresCount = parsed.failures.length
    summary.failures = parsed.failures.slice(0, MAX_REPORTED_ITEMS)

    const runApply = async () => {
      const [
        allSources,
        allOrgs,
        allProviders,
        allModels,
        allOpenRouterRefs,
        allHuggingFaceRefs,
        allProviderModels,
        allDevLinks,
      ] = skipDatabaseReads
        ? ([
            [] as Awaited<ReturnType<typeof repository.findAllCatalogSources>>,
            [] as Awaited<ReturnType<typeof repository.findAllOrganizations>>,
            [] as Awaited<ReturnType<typeof repository.findAllProviders>>,
            [] as Awaited<ReturnType<typeof repository.findAllModels>>,
            [] as Awaited<
              ReturnType<typeof repository.findAllExternalRefsBySource>
            >,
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
            repository.findAllModels(),
            repository.findAllExternalRefsBySource(
              'model',
              OPENROUTER_SOURCE_KEY
            ),
            repository.findAllExternalRefsBySource('model', 'huggingface'),
            repository.findAllProviderModels(),
            repository.findAllModelOrganizationLinks('developer'),
          ])

      const sourcePriorities = new Map<string, number>()
      for (const s of allSources) sourcePriorities.set(s.key, s.priority)
      const priorityOf = (sourceKey: string | null | undefined): number =>
        (sourceKey ? sourcePriorities.get(sourceKey) : undefined) ??
        catalogSourcePriority(sourceKey)

      const existingOrgKeys = new Set(allOrgs.map((row) => row.key))
      const existingProviderKeys = new Set(allProviders.map((row) => row.key))
      const existingModelIdentities = new Map<string, ExistingModelIdentity>()
      for (const row of allModels) {
        existingModelIdentities.set(row.key, {
          key: row.key,
          developerOrgKey: row.developerOrgKey,
          providerKey: row.providerKey,
        })
      }

      const existingOpenRouterProviderModelMap = new Map<string, string>()
      const existingProviderModelsByIdentity = new Map<
        string,
        (typeof allProviderModels)[number]
      >()
      for (const row of allProviderModels) {
        existingProviderModelsByIdentity.set(
          `${row.providerKey}\0${row.routeIdentity}\0${row.rawModelIdentifier}`,
          row
        )
        if (
          row.providerKey === OPENROUTER_PROVIDER_KEY &&
          row.routeIdentity === ''
        ) {
          existingOpenRouterProviderModelMap.set(
            row.rawModelIdentifier,
            row.modelKey
          )
        }
      }

      const existingOpenRouterRefsById = new Map(
        allOpenRouterRefs.map((row) => [row.externalId, row])
      )
      const existingOpenRouterRefMap = new Map(
        allOpenRouterRefs.map((row) => [row.externalId, row.entityKey])
      )
      const existingHuggingFaceRefMap = new Map(
        allHuggingFaceRefs.map((row) => [row.externalId, row.entityKey])
      )
      const existingDevLinks = new Set(
        allDevLinks.map((row) => `${row.modelKey}\0${row.organizationKey}`)
      )

      const mapped = mapOpenRouterCatalog(parsed, {
        existingModelsByKey: existingModelIdentities,
        existingOpenRouterProviderModels: existingOpenRouterProviderModelMap,
        existingOpenRouterExternalRefs: existingOpenRouterRefMap,
        existingHuggingFaceExternalRefs: existingHuggingFaceRefMap,
        existingOrganizationKeys: existingOrgKeys,
        existingProviderKeys,
      })
      options.onMapped?.(mapped)

      summary.resolution = mapped.resolution
      summary.skipped = mapped.skipped
      const allConflicts: OpenRouterMappingConflict[] = [...mapped.conflicts]

      // 1. Organizations (unknown authors only)
      const orgsToCreate: Prisma.AiOrganizationCreateManyInput[] = []
      summary.counts.organizations.seen = mapped.organizations.length
      for (const org of mapped.organizations) {
        summary.counts.organizations.created += 1
        orgsToCreate.push({
          id: generateId('aiOrganization'),
          key: org.key,
          name: org.name,
          legalName: null,
          type: org.type,
          status: org.status,
          websiteUrl: null,
          documentationUrl: null,
          description: null,
          countryCode: null,
          sourceKey: org.sourceKey,
          verificationStatus: org.verificationStatus,
          logoKey: brandKey('organizations', org.key),
          lastVerifiedAt: null,
          createdAt: now,
          updatedAt: now,
        })
      }
      if (apply) {
        await repository.createOrganizationsMany(orgsToCreate)
      }

      // 2. Providers (missing lab providers + openrouter provider)
      const providersToCreate: Prisma.AiProviderCreateManyInput[] = []
      summary.counts.providers.seen = mapped.providers.length
      for (const provider of mapped.providers) {
        summary.counts.providers.created += 1
        providersToCreate.push({
          id: generateId('aiProvider'),
          key: provider.key,
          name: provider.name,
          iconKey: brandKey('providers', provider.key),
          organizationKey: provider.organizationKey,
          websiteUrl: null,
          documentationUrl: provider.documentationUrl,
          sourceKey: provider.sourceKey,
          createdAt: now,
          updatedAt: now,
        })
      }
      if (apply) {
        await repository.createProvidersMany(providersToCreate)
      }

      // 3. Newly created models only (resolved models are never mutated)
      const modelsToCreate: Prisma.AiModelCreateManyInput[] = []
      const devLinksToCreate: Prisma.AiModelOrganizationCreateManyInput[] = []
      summary.counts.models.seen = mapped.modelsToCreate.length
      for (const model of mapped.modelsToCreate) {
        summary.counts.models.created += 1
        modelsToCreate.push(
          applyManualOverrides({
            id: generateId('aiModel'),
            key: model.key,
            name: model.name,
            providerKey: model.providerKey,
            iconKey: brandKey('organizations', model.developerOrgKey),
            aliases: [],
            familyKey: null,
            description: model.description,
            knowledgeCutoff: model.knowledgeCutoff,
            openWeights: model.openWeights,
            lastUpdatedAt: null,
            upstreamModelId: model.upstreamModelId,
            developerOrgKey: model.developerOrgKey,
            lifecycle: model.lifecycle,
            recordClass: model.recordClass,
            verificationStatus: model.verificationStatus,
            capabilities: model.capabilities as Prisma.InputJsonValue,
            contextWindow: model.contextWindow,
            maxOutputTokens: model.maxOutputTokens,
            releasedAt: model.releasedAt,
            deprecatedAt: null,
            documentationUrl: null,
            sourceKey: model.sourceKey,
            firstSeenAt: now,
            lastSeenAt: now,
            lastVerifiedAt: null,
            metadata:
              (model.metadata as Prisma.InputJsonValue | null) ?? undefined,
            createdAt: now,
            updatedAt: now,
          })
        )
        if (!existingDevLinks.has(`${model.key}\0${model.developerOrgKey}`)) {
          existingDevLinks.add(`${model.key}\0${model.developerOrgKey}`)
          devLinksToCreate.push({
            id: generateId('aiModelOrganization'),
            modelKey: model.key,
            organizationKey: model.developerOrgKey,
            role: 'developer',
            isPrimary: true,
            createdAt: now,
          })
        }
      }
      if (apply) {
        await repository.createModelsMany(modelsToCreate)
        await repository.createModelOrganizationLinksMany(devLinksToCreate)
      }

      // 4. External references (sourceKey: 'openrouter')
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
        const existingRef = existingOpenRouterRefsById.get(ref.externalId)
        if (!existingRef) {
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
        } else if (existingRef.entityKey !== ref.entityKey) {
          summary.counts.externalRefs.conflicted += 1
          allConflicts.push({
            bareKey: ref.entityKey,
            incomingId: ref.externalId,
            existingKey: existingRef.entityKey,
            existingDeveloper: 'unknown',
            assignedKey: ref.entityKey,
            reason: `External ref "${ref.externalId}" points to "${existingRef.entityKey}", cannot repoint to "${ref.entityKey}".`,
          })
        } else if (!existingRef.externalUrl && ref.externalUrl) {
          summary.counts.externalRefs.updated += 1
          externalRefsToUpdate.push({
            id: existingRef.id,
            externalUrl: ref.externalUrl,
            lastSeenAt: now,
          })
        } else {
          summary.counts.externalRefs.unchanged += 1
          externalRefsToTouch.push(existingRef.id)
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

      // 5. Provider models (openrouter offerings + :free provider-scoped aliases)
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
        const identity = `${offering.providerKey}\0${offering.routeIdentity}\0${offering.rawModelIdentifier}`
        const existingOffering =
          existingProviderModelsByIdentity.get(identity) ?? null
        const incoming = {
          id: existingOffering?.id ?? generateId('aiProviderModel'),
          providerKey: offering.providerKey as string,
          modelKey: offering.modelKey,
          routeKey: offering.routeKey as string | null,
          routeIdentity: offering.routeIdentity as string,
          rawModelIdentifier: offering.rawModelIdentifier,
          status: offering.status as string,
          optionDescriptors: offering.optionDescriptors as unknown,
          sourceKey: offering.sourceKey as string | null,
          firstSeenAt: existingOffering?.firstSeenAt ?? now,
          lastSeenAt: now,
          lastVerifiedAt: existingOffering?.lastVerifiedAt ?? null,
          metadata: offering.metadata as unknown,
          createdAt: existingOffering?.createdAt ?? now,
          updatedAt: now,
        }

        const merged = mergeCatalogEntity({
          existing: existingOffering,
          incoming,
          existingSource: existingOffering?.sourceKey,
          existingSourcePriority: existingOffering
            ? priorityOf(existingOffering.sourceKey)
            : undefined,
          incomingSource: OPENROUTER_SOURCE_KEY,
          incomingSourcePriority: CATALOG_SOURCE_PRIORITIES.openrouter,
          identityFields: ['modelKey'],
        })

        if (merged.result === 'conflicted') {
          summary.counts.providerModels.conflicted += 1
          allConflicts.push({
            bareKey: offering.rawModelIdentifier,
            incomingId: `${offering.providerKey}/${offering.rawModelIdentifier}`,
            existingKey: existingOffering?.modelKey ?? offering.modelKey,
            existingDeveloper: offering.providerKey,
            assignedKey: offering.modelKey,
            reason: `Provider offering "${offering.providerKey}/${offering.rawModelIdentifier}" is bound to "${existingOffering?.modelKey ?? 'unknown'}", cannot rebind to "${offering.modelKey}".`,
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

        await repository.updateCatalogSourceSyncState(OPENROUTER_SOURCE_KEY, {
          contentHash,
          lastCheckedAt: now,
          lastSyncAt: now,
          lastSuccessfulSyncAt: now,
          updatedAt: now,
        })

        const reconciliation = await reconcileAllExactObservations()
        summary.reconciliation = reconciliation
        summary.reconciledObservations = reconciliation.resolved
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
        aliasesAdded: summary.skipped.freeVariantAliased,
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
    log.error({ err: error }, 'ai_catalog_openrouter_sync_failed')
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
        aliasesAdded: summary.skipped.freeVariantAliased,
        conflicts: summary.conflictsCount,
        failures: summary.failuresCount,
        errorSummary: message,
      })
    }
    return summary
  }
}
