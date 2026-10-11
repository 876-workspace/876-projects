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

const log = getLogger('ai-catalog-seed')

// Sources the bootstrap seed may overwrite. Rows written by live discovery
// or manual curation only receive fill-missing writes from the seed, so
// fresher discovery is never clobbered by a redeploy.
const SEED_WRITABLE_SOURCES = new Set(['seed', 'legacy-code-catalog', ''])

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
  }
}

function seedDateToDb(value: string): bigint {
  return BigInt(Math.floor(Date.parse(`${value}T00:00:00Z`) / 1000))
}

function isSeedWritable(sourceKey: unknown): boolean {
  if (sourceKey === null || sourceKey === undefined) return true
  return SEED_WRITABLE_SOURCES.has(String(sourceKey))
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
    for (const source of [
      { key: 'seed', name: 'Bootstrap seed', type: 'seed', priority: 400 },
      {
        key: 'runtime-observation',
        name: 'Runtime observation',
        type: 'runtime',
        priority: 500,
      },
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
    for (const org of catalog.organizations) {
      const existing = await repository.findOrganization(org.key)
      if (existing) summary.organizationsUpdated += 1
      else summary.organizationsCreated += 1
      if (!apply) continue
      await repository.upsertOrganizationByKey({
        id:
          (existing?.id as string | undefined) ?? generateId('aiOrganization'),
        key: org.key,
        name: org.name,
        legalName: org.legalName ?? null,
        type: org.type,
        status: org.status,
        websiteUrl: org.websiteUrl ?? null,
        documentationUrl: org.documentationUrl ?? null,
        description: org.description ?? null,
        countryCode: org.countryCode ?? null,
        updatedAt: now,
        createdAt: (existing?.createdAt as bigint | undefined) ?? now,
      })
    }

    for (const provider of catalog.providers) {
      const existing = await repository.findProvider(provider.key)
      if (existing) summary.providersUpdated += 1
      else summary.providersCreated += 1
      if (!apply) continue
      await repository.upsertProviderByKey({
        id: (existing?.id as string | undefined) ?? generateId('aiProvider'),
        key: provider.key,
        name: provider.name,
        iconKey: provider.iconKey ?? null,
        organizationKey: provider.organizationKey ?? null,
        websiteUrl: provider.websiteUrl ?? null,
        documentationUrl: provider.documentationUrl ?? null,
        updatedAt: now,
        createdAt: (existing?.createdAt as bigint | undefined) ?? now,
      })
    }

    for (const model of catalog.models) {
      const existing = (await repository.findModelRow(model.key)) as
        (Record<string, unknown> & { id: string; createdAt: bigint }) | null
      if (existing) summary.modelsUpdated += 1
      else summary.modelsCreated += 1
      if (!apply) continue

      const base = {
        id: existing?.id ?? generateId('aiModel'),
        key: model.key,
        name: model.name,
        providerKey: model.providerKey,
        iconKey: model.iconKey ?? null,
        aliases: model.aliases.map((entry) => entry.alias),
        family: model.family ?? null,
        upstreamModelId: null,
        canonicalModelId: null,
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
        sourceKey: model.sourceKey,
        firstSeenAt: null,
        lastSeenAt: null,
        lastVerifiedAt: seedDateToDb(model.lastVerifiedAt),
        metadata: null,
        updatedAt: now,
        createdAt: existing?.createdAt ?? now,
      }

      if (!existing) {
        await repository.upsertModelByKey({
          ...base,
          firstSeenAt: now,
          lastSeenAt: now,
        })
      } else if ((existing['providerKey'] as string) !== model.providerKey) {
        // Same key claimed by another provider: never silently reassign.
        summary.conflicts += 1
        log.warn(
          { modelKey: model.key, seedProvider: model.providerKey },
          'ai_catalog_seed_model_conflict'
        )
      } else if (isSeedWritable(existing['sourceKey'])) {
        await repository.upsertModelByKey(base)
      } else {
        const patch: Record<string, unknown> = {}
        for (const [field, value] of Object.entries({
          family: base.family,
          developerOrgKey: base.developerOrgKey,
          capabilities: base.capabilities,
          contextWindow: base.contextWindow,
          maxOutputTokens: base.maxOutputTokens,
          documentationUrl: base.documentationUrl,
          lastSeenAt: now,
        })) {
          if (value !== null && value !== undefined && existing[field] === null)
            patch[field] = value
        }
        if (Object.keys(patch).length > 0) {
          patch['updatedAt'] = now
          await repository.updateModelFields(model.key, patch)
        }
      }

      // Developer relationship (primary) for reporting.
      await repository.upsertModelOrganizationLink({
        id: generateId('aiModelOrganization'),
        modelKey: model.key,
        organizationKey: model.developerOrganizationKey,
        role: 'developer',
        isPrimary: true,
        createdAt: now,
      })

      for (const entry of model.aliases) {
        await repository.upsertModelAliasRecord({
          id: generateId('aiModelAlias'),
          modelKey: model.key,
          alias: entry.alias,
          scope: entry.scope,
          harnessKey: entry.harnessKey ?? null,
          routeKey: entry.routeKey ?? null,
          sourceKey: model.sourceKey,
          createdAt: now,
          lastSeenAt: now,
        })
        summary.aliasesAdded += 1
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
      if (existing) summary.harnessesUpdated += 1
      else summary.harnessesCreated += 1
      if (!apply) continue
      await repository.upsertHarnessByKey({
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
        sourceKey: harness.sourceKey,
        firstSeenAt: null,
        lastSeenAt: now,
        lastVerifiedAt: seedDateToDb(harness.lastVerifiedAt),
        updatedAt: now,
        createdAt: (existing?.createdAt as bigint | undefined) ?? now,
      })
    }

    for (const route of catalog.routes) {
      const existing = await repository.findRoute(route.key)
      if (existing) summary.routesUpdated += 1
      else summary.routesCreated += 1
      if (!apply) continue
      await repository.upsertRouteByKey({
        id: (existing?.id as string | undefined) ?? generateId('aiRoute'),
        key: route.key,
        name: route.name,
        gatewayProviderKey: route.gatewayProviderKey ?? null,
        kind: route.kind ?? null,
        status: route.status,
        createdAt: (existing?.createdAt as bigint | undefined) ?? now,
        updatedAt: now,
      })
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
          sourceKey: binding.sourceKey,
          lastVerifiedAt: seedDateToDb(binding.lastVerifiedAt),
          updatedAt: now,
          createdAt: now,
        })
        summary.harnessModels += 1
      }

      for (const alias of deriveHarnessAliases()) {
        await repository.upsertModelAliasRecord({
          id: generateId('aiModelAlias'),
          modelKey: alias.modelKey as string,
          alias: alias.alias,
          scope: alias.scope,
          harnessKey: alias.harnessKey ?? null,
          routeKey: alias.routeKey ?? null,
          sourceKey: 'seed',
          createdAt: now,
          lastSeenAt: now,
        })
        summary.aliasesAdded += 1
      }
    }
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
        catalog.harnesses.length,
      entitiesCreated:
        summary.organizationsCreated +
        summary.providersCreated +
        summary.modelsCreated +
        summary.harnessesCreated,
      entitiesUpdated:
        summary.organizationsUpdated +
        summary.providersUpdated +
        summary.modelsUpdated +
        summary.harnessesUpdated,
      aliasesAdded: summary.aliasesAdded,
      conflicts: summary.conflicts,
      failures,
      errorSummary: failures > 0 ? 'See service logs (ai-catalog-seed).' : null,
    })
  }

  return { data: summary, error: null }
}
