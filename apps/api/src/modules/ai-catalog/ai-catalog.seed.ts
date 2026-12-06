import {
  deriveHarnessAliases,
  validateSeedCatalog,
} from '@876/projects/ai-catalog/seed'
import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { ServiceResult } from '../delivery/index.js'
import { getError } from '../../http/errors.js'
import * as repository from './ai-catalog.repository.js'
import {
  mergeCatalogEntity,
  CATALOG_SOURCE_PRIORITIES,
} from './ai-catalog.merge.js'
import { reconcileExactObservations } from './ai-catalog.reconciliation.js'

const log = getLogger('ai-catalog-seed')

export type AiCatalogSeedSummary = {
  organizationsCreated: number
  organizationsUpdated: number
  providersCreated: number
  providersUpdated: number
  modelsCreated: number
  modelsUpdated: number
  harnessesCreated: number
  harnessesUpdated: number
  routesCreated: number
  routesUpdated: number
  harnessRoutes: number
  harnessModels: number
  aliasesAdded: number
  externalRefs: number
  conflicts: number
  unchanged: number
  skippedByPrecedence: number
}

function emptySummary(): AiCatalogSeedSummary {
  return {
    organizationsCreated: 0,
    organizationsUpdated: 0,
    providersCreated: 0,
    providersUpdated: 0,
    modelsCreated: 0,
    modelsUpdated: 0,
    harnessesCreated: 0,
    harnessesUpdated: 0,
    routesCreated: 0,
    routesUpdated: 0,
    harnessRoutes: 0,
    harnessModels: 0,
    aliasesAdded: 0,
    externalRefs: 0,
    conflicts: 0,
    unchanged: 0,
    skippedByPrecedence: 0,
  }
}

function seedDateToDb(value: string): bigint {
  return BigInt(Math.floor(Date.parse(`${value}T00:00:00Z`) / 1000))
}

function supportedCapabilities(
  capabilities: Record<string, boolean>
): string[] {
  return Object.entries(capabilities)
    .filter(([, supported]) => supported)
    .map(([capability]) => capability)
}

// Idempotent database bootstrap for the AI Runtime Catalogue. Safe to run
// repeatedly: existing rows are updated in place (or fill-missing when a
// higher-confidence source owns them), additive records upsert by identity,
// and nothing is ever deleted.
export async function syncBootstrapAiCatalog(options?: {
  apply?: boolean
}): Promise<ServiceResult<AiCatalogSeedSummary>> {
  const apply = options?.apply ?? true
  const summary = emptySummary()
  async function saveEntity<T extends { sourceKey?: string | null }>(
    existing: Partial<NoInfer<T>> | null,
    incoming: NoInfer<T>,
    write: (data: T) => Promise<unknown>,
    kind: 'organizations' | 'providers' | 'models' | 'harnesses' | 'routes',
    identityFields?: readonly (keyof T)[]
  ) {
    const source = existing?.sourceKey
      ? await repository.findCatalogSource(existing.sourceKey)
      : null
    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: existing?.sourceKey,
      existingSourcePriority: source?.priority,
      incomingSource: 'seed',
      identityFields,
    })
    if (merged.result === 'conflicted') summary.conflicts += 1
    else if (merged.result === 'unchanged') summary.unchanged += 1
    else if (merged.result === 'skipped-by-precedence')
      summary.skippedByPrecedence += 1
    else {
      const counter: `${typeof kind}Created` | `${typeof kind}Updated` =
        merged.result === 'created' ? `${kind}Created` : `${kind}Updated`
      summary[counter] += 1
      if (apply) await write(merged.data)
    }
    return merged.result
  }

  let catalog
  try {
    catalog = validateSeedCatalog()
  } catch (error) {
    log.error({ err: error }, 'ai_catalog_seed_invalid')
    return { data: null, error: getError('projects/ai-catalog-seed-invalid') }
  }

  const now = toDbUnixSeconds(nowUnixSeconds()) as bigint
  const runId = generateId('aiCatalogSyncRun')
  let failures = 0

  if (apply) {
    const sourceKeys = new Set([
      ...catalog.models.flatMap((model) => [
        model.sourceKey,
        ...model.externalRefs.map((ref) => ref.sourceKey),
      ]),
      ...catalog.harnesses.map((harness) => harness.sourceKey),
      ...catalog.harnessModels.map((binding) => binding.sourceKey),
    ])
    for (const source of [
      {
        key: 'seed',
        name: 'Bootstrap seed',
        type: 'seed',
        priority: CATALOG_SOURCE_PRIORITIES.seed,
      },
      {
        key: 'runtime-observation',
        name: 'Runtime observation',
        type: 'runtime',
        priority: CATALOG_SOURCE_PRIORITIES.runtime,
      },
      {
        key: 'manual',
        name: 'Manual curation',
        type: 'manual',
        priority: CATALOG_SOURCE_PRIORITIES.manual,
      },
      ...[...sourceKeys]
        .filter((key) => key !== 'seed' && key !== 'runtime-observation')
        .map((key) => ({
          key,
          name: key,
          type: catalog.providers.some((provider) => provider.key === key)
            ? 'provider-api'
            : 'harness',
          priority: catalog.providers.some((provider) => provider.key === key)
            ? CATALOG_SOURCE_PRIORITIES['provider-api']
            : CATALOG_SOURCE_PRIORITIES.harness,
        })),
    ]) {
      await repository.ensureCatalogSource({
        id: generateId('aiCatalogSource'),
        ...source,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      })
    }
    await repository.createSyncRun({
      id: runId,
      sourceKey: 'seed',
      startedAt: now,
    })
  }

  try {
    const mutate = async () => {
      for (const org of catalog.organizations) {
        const existing = await repository.findOrganization(org.key)
        await saveEntity(
          existing,
          {
            id:
              (existing?.id as string | undefined) ??
              generateId('aiOrganization'),
            key: org.key,
            name: org.name,
            legalName: org.legalName ?? null,
            type: org.type,
            status: org.status,
            websiteUrl: org.websiteUrl ?? null,
            documentationUrl: org.documentationUrl ?? null,
            description: org.description ?? null,
            countryCode: org.countryCode ?? null,
            sourceKey: 'seed',
            verificationStatus: org.verificationStatus,
            logoKey: org.logoKey ?? null,
            lastVerifiedAt: org.lastVerifiedAt
              ? seedDateToDb(org.lastVerifiedAt)
              : null,
            updatedAt: now,
            createdAt: (existing?.createdAt as bigint | undefined) ?? now,
          },
          repository.upsertOrganizationByKey,
          'organizations'
        )
      }

      for (const provider of catalog.providers) {
        const existing = await repository.findProvider(provider.key)
        await saveEntity(
          existing,
          {
            id:
              (existing?.id as string | undefined) ?? generateId('aiProvider'),
            key: provider.key,
            name: provider.name,
            iconKey: provider.iconKey ?? null,
            organizationKey: provider.organizationKey ?? null,
            websiteUrl: provider.websiteUrl ?? null,
            documentationUrl: provider.documentationUrl ?? null,
            sourceKey: 'seed',
            updatedAt: now,
            createdAt: (existing?.createdAt as bigint | undefined) ?? now,
          },
          repository.upsertProviderByKey,
          'providers'
        )
      }

      for (const model of catalog.models) {
        const existing = await repository.findModelRow(model.key)
        if (apply && model.family) {
          await repository.upsertModelFamilyByKey({
            id: generateId('aiModelFamily'),
            key: model.family,
            name: model.family
              .replace(/-/g, ' ')
              .replace(/\b\w/g, (letter) => letter.toUpperCase()),
            developerOrgKey: model.developerOrganizationKey ?? null,
            sourceKey: 'seed',
            createdAt: now,
            updatedAt: now,
          })
        }

        const base = {
          id: existing?.id ?? generateId('aiModel'),
          key: model.key,
          name: model.name,
          providerKey: model.providerKey,
          iconKey: model.iconKey ?? null,
          aliases: model.aliases.map((entry) => entry.alias),
          familyKey: model.family ?? null,
          upstreamModelId: null,
          developerOrgKey: model.developerOrganizationKey,
          lifecycle: model.lifecycle,
          recordClass: model.recordClass,
          verificationStatus: model.verificationStatus,
          capabilities: model.capabilities,
          contextWindow: model.contextWindow ?? null,
          maxOutputTokens: model.maxOutputTokens ?? null,
          releasedAt: null,
          deprecatedAt: null,
          documentationUrl: model.documentationUrl ?? null,
          sourceKey: 'seed',
          firstSeenAt: null,
          lastSeenAt: null,
          lastVerifiedAt:
            model.verificationStatus === 'unverified'
              ? null
              : seedDateToDb(model.lastVerifiedAt),
          metadata: {
            evidenceSourceKey: model.sourceKey,
            documentationUrl: model.documentationUrl ?? null,
            seedAssertedDate: model.lastVerifiedAt,
          },
          updatedAt: now,
          createdAt: existing?.createdAt ?? now,
        }

        const mergeResult = await saveEntity(
          existing,
          {
            ...base,
            firstSeenAt: existing?.firstSeenAt ?? now,
            lastSeenAt: now,
          },
          repository.upsertModelByKey,
          'models',
          ['providerKey']
        )
        if (!apply || mergeResult === 'conflicted') continue

        // Developer relationship (primary) for reporting.
        if (model.runtimeOptions.length > 0)
          await repository.upsertProviderModelBinding({
            id: generateId('aiProviderModel'),
            providerKey: model.providerKey,
            modelKey: model.key,
            routeKey: null,
            rawModelIdentifier: model.key,
            optionDescriptors: model.runtimeOptions,
            sourceKey: 'seed',
            lastVerifiedAt:
              model.verificationStatus === 'unverified'
                ? null
                : seedDateToDb(model.lastVerifiedAt),
            metadata: {
              evidenceSourceKey: model.sourceKey,
              documentationUrl: model.documentationUrl ?? null,
              seedAssertedDate: model.lastVerifiedAt,
            },
            createdAt: now,
            updatedAt: now,
          })
        await repository.upsertModelOrganizationLink({
          id: generateId('aiModelOrganization'),
          modelKey: model.key,
          organizationKey:
            existing?.sourceKey && existing.sourceKey !== 'seed'
              ? (existing.developerOrgKey ?? model.developerOrganizationKey)
              : model.developerOrganizationKey,
          role: 'developer',
          isPrimary: true,
          createdAt: now,
        })

        for (const entry of model.aliases) {
          const aliasId = generateId('aiModelAlias')
          const alias = await repository.upsertModelAliasRecord({
            id: aliasId,
            modelKey: model.key,
            alias: entry.alias,
            scope: entry.scope,
            harnessKey: entry.harnessKey ?? null,
            routeKey: entry.routeKey ?? null,
            sourceKey: 'seed',
            createdAt: now,
            lastSeenAt: now,
          })
          if (alias.id === aliasId) summary.aliasesAdded += 1
        }

        for (const ref of model.externalRefs) {
          await repository.upsertExternalRef({
            id: generateId('aiCatalogExternalRef'),
            entityType: 'model',
            entityKey: model.key,
            sourceKey: ref.sourceKey,
            externalId: ref.externalId,
            externalUrl: ref.externalUrl ?? null,
            firstSeenAt: now,
            lastSeenAt: now,
          })
          summary.externalRefs += 1
        }
      }

      for (const harness of catalog.harnesses) {
        const existing = await repository.findHarness(harness.key)
        await saveEntity(
          existing,
          {
            id: (existing?.id as string | undefined) ?? generateId('aiHarness'),
            key: harness.key,
            name: harness.name,
            iconKey: harness.iconKey ?? null,
            providerKey: harness.providerKey ?? null,
            capabilities: supportedCapabilities(harness.capabilities),
            kind: harness.kind,
            status: harness.status,
            organizationKey: harness.organizationKey ?? null,
            websiteUrl: harness.websiteUrl ?? null,
            documentationUrl: harness.documentationUrl ?? null,
            openSource: harness.openSource ?? null,
            repositoryUrl: harness.repositoryUrl ?? null,
            discoveryAdapter: harness.discoveryAdapter ?? null,
            verificationStatus: harness.verificationStatus,
            sourceKey: 'seed',
            firstSeenAt: null,
            lastSeenAt: now,
            lastVerifiedAt:
              harness.verificationStatus === 'unverified'
                ? null
                : seedDateToDb(harness.lastVerifiedAt),
            updatedAt: now,
            createdAt: (existing?.createdAt as bigint | undefined) ?? now,
          },
          repository.upsertHarnessByKey,
          'harnesses'
        )
      }

      for (const route of catalog.routes) {
        const existing = await repository.findRoute(route.key)
        await saveEntity(
          existing,
          {
            id: (existing?.id as string | undefined) ?? generateId('aiRoute'),
            key: route.key,
            name: route.name,
            gatewayProviderKey: route.gatewayProviderKey ?? null,
            kind: route.kind ?? null,
            status: route.status,
            sourceKey: 'seed',
            createdAt: (existing?.createdAt as bigint | undefined) ?? now,
            updatedAt: now,
          },
          repository.upsertRouteByKey,
          'routes'
        )
      }

      if (apply) {
        for (const link of catalog.harnessRoutes) {
          await repository.upsertHarnessRouteLink({
            id: generateId('aiHarnessRoute'),
            harnessKey: link.harnessKey,
            routeKey: link.routeKey,
            providerKey: link.providerKey ?? null,
            createdAt: now,
          })
          summary.harnessRoutes += 1
        }

        for (const binding of catalog.harnessModels) {
          await repository.upsertHarnessModelBinding({
            id: generateId('aiHarnessModel'),
            harnessKey: binding.harnessKey,
            modelKey: binding.modelKey,
            routeKey: binding.routeKey ?? null,
            rawModelIdentifier: binding.rawModelIdentifier,
            displayName: binding.displayName ?? null,
            status: binding.status,
            optionDescriptors: binding.optionDescriptors,
            sourceKey: 'seed',
            lastVerifiedAt: seedDateToDb(binding.lastVerifiedAt),
            updatedAt: now,
            createdAt: now,
          })
          summary.harnessModels += 1
        }

        for (const alias of deriveHarnessAliases()) {
          const aliasId = generateId('aiModelAlias')
          const row = await repository.upsertModelAliasRecord({
            id: aliasId,
            modelKey: alias.modelKey as string,
            alias: alias.alias,
            scope: alias.scope,
            harnessKey: alias.harnessKey ?? null,
            routeKey: alias.routeKey ?? null,
            sourceKey: 'seed',
            createdAt: now,
            lastSeenAt: now,
          })
          if (row.id === aliasId) summary.aliasesAdded += 1
        }
      }
    }
    if (apply)
      await repository.withCatalogTransaction(async () => {
        await mutate()
        await reconcileExactObservations()
      })
    else await mutate()
  } catch (error) {
    failures += 1
    log.error({ err: error }, 'ai_catalog_seed_failed')
  }

  if (apply) {
    await repository.finishSyncRun(runId, {
      completedAt: toDbUnixSeconds(nowUnixSeconds()) as bigint,
      status: failures > 0 ? 'failed' : 'completed',
      entitiesSeen:
        catalog.organizations.length +
        catalog.providers.length +
        catalog.models.length +
        catalog.harnesses.length +
        catalog.routes.length,
      entitiesCreated:
        summary.organizationsCreated +
        summary.providersCreated +
        summary.modelsCreated +
        summary.harnessesCreated +
        summary.routesCreated,
      entitiesUpdated:
        summary.organizationsUpdated +
        summary.providersUpdated +
        summary.modelsUpdated +
        summary.harnessesUpdated +
        summary.routesUpdated,
      entitiesUnchanged: summary.unchanged,
      entitiesSkippedByPrecedence: summary.skippedByPrecedence,
      aliasesAdded: summary.aliasesAdded,
      conflicts: summary.conflicts,
      failures,
      errorSummary: failures > 0 ? 'See service logs (ai-catalog-seed).' : null,
    })
  }

  return failures > 0
    ? { data: null, error: getError('projects/ai-catalog-seed-failed') }
    : { data: summary, error: null }
}
