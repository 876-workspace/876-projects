import { normalizeRawModelIdentifier } from '@876/projects/ai-runtime'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { splitEffortSuffix } from './ai-catalog.effort.js'
import { db } from './ai-catalog.transaction-repository.js'

type Model = {
  key: string
  name: string
  aliases: string[]
  familyKey: string | null
  developerOrgKey: string | null
  providerKey: string
}
type Alias = {
  alias: string
  modelKey: string
  scope: string
  tenantId: string | null
  harnessKey: string | null
  routeKey: string | null
}
type Ref = { externalId: string; entityKey: string }

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s()]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function matchExecutionModel(
  raw: string,
  models: Model[],
  aliases: Alias[],
  refs: Ref[],
  context: {
    tenantId: string
    harnessKey: string | null
    routeKey: string | null
  }
) {
  const full = normalize(raw)
  const bare = full.includes('/') ? full.slice(full.indexOf('/') + 1) : full
  const lookup = (candidate: string): Model | null => {
    const keys = new Set<string>()
    for (const model of models) {
      if (
        [model.key, model.name, ...model.aliases].some(
          (value) => normalize(value) === candidate
        )
      )
        keys.add(model.key)
    }
    for (const alias of aliases) {
      if (normalize(alias.alias) !== candidate) continue
      if (alias.tenantId && alias.tenantId !== context.tenantId) continue
      if (alias.harnessKey && alias.harnessKey !== context.harnessKey) continue
      if (alias.routeKey && alias.routeKey !== context.routeKey) continue
      keys.add(alias.modelKey)
    }
    for (const ref of refs)
      if (normalize(ref.externalId) === candidate) keys.add(ref.entityKey)
    if (keys.size !== 1) return null
    return models.find((model) => model.key === [...keys][0]) ?? null
  }
  for (const candidate of [...new Set([full, bare])]) {
    const split = splitEffortSuffix(candidate)
    for (const [value, effort] of [
      [candidate, null],
      ...(split ? [[split.base, split.effort]] : []),
    ] as [string, string | null][]) {
      const model =
        lookup(value) ??
        lookup(
          value.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2}|v\d+(?:\.\d+)*)$/, '')
        )
      if (model) return { model, effort }
    }
  }
  return null
}

export async function backfillCatalogExecutions() {
  const database = db()
  const [models, aliases, refs] = await Promise.all([
    database.aiModel.findMany({
      select: {
        key: true,
        name: true,
        aliases: true,
        familyKey: true,
        developerOrgKey: true,
        providerKey: true,
      },
    }),
    database.aiModelAlias.findMany({
      select: {
        alias: true,
        modelKey: true,
        scope: true,
        tenantId: true,
        harnessKey: true,
        routeKey: true,
      },
    }),
    database.aiCatalogExternalRef.findMany({
      where: { entityType: 'model' },
      select: { externalId: true, entityKey: true },
    }),
  ])
  let cursor: string | undefined
  let examined = 0
  let updated = 0
  const unresolved = new Map<string, number>()
  for (;;) {
    const rows = await database.execution.findMany({
      where: {
        canonicalModelKey: null,
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: 200,
      select: {
        id: true,
        tenantId: true,
        harnessKey: true,
        routeKey: true,
        rawModelIdentifier: true,
        modelKey: true,
        reasoningEffort: true,
        reasoningCanonical: true,
      },
    })
    for (const row of rows) {
      examined++
      const raw = row.rawModelIdentifier?.trim() || row.modelKey?.trim()
      if (!raw) continue
      const match = matchExecutionModel(raw, models, aliases, refs, row)
      if (match) {
        const result = await database.execution.updateMany({
          where: {
            id: row.id,
            canonicalModelKey: null,
            ...(match.effort && row.reasoningEffort === null
              ? { reasoningEffort: null }
              : {}),
            ...(match.effort && row.reasoningCanonical === null
              ? { reasoningCanonical: null }
              : {}),
          },
          data: {
            canonicalModelKey: match.model.key,
            modelFamily: match.model.familyKey,
            modelDeveloperOrgKey: match.model.developerOrgKey,
            modelProviderKey: match.model.providerKey,
            ...(match.effort && row.reasoningEffort === null
              ? { reasoningEffort: match.effort }
              : {}),
            ...(match.effort && row.reasoningCanonical === null
              ? { reasoningCanonical: match.effort }
              : {}),
          },
        })
        updated += result.count
      } else {
        unresolved.set(raw, (unresolved.get(raw) ?? 0) + 1)
        const normalizedIdentifier = normalizeRawModelIdentifier(raw)
        const identity = {
          tenantIdentity: row.tenantId,
          normalizedIdentifier,
          harnessIdentity: row.harnessKey ?? '',
          routeIdentity: row.routeKey ?? '',
          providerIdentity: '',
        }
        const now = BigInt(nowUnixSeconds())
        await database.aiModelObservation.upsert({
          where: {
            tenantIdentity_normalizedIdentifier_harnessIdentity_routeIdentity_providerIdentity:
              identity,
          },
          create: {
            id: generateId('aiModelObservation'),
            ...identity,
            tenantId: row.tenantId,
            harnessKey: row.harnessKey,
            routeKey: row.routeKey,
            rawModelIdentifier: raw,
            firstSeenAt: now,
            lastSeenAt: now,
            createdAt: now,
            updatedAt: now,
          },
          update: {},
        })
      }
    }
    if (rows.length < 200) break
    cursor = rows[rows.length - 1]?.id
  }
  return {
    examined,
    updated,
    unresolved: [...unresolved]
      .map(([identifier, count]) => ({ identifier, count }))
      .sort(
        (a, b) => b.count - a.count || a.identifier.localeCompare(b.identifier)
      )
      .slice(0, 50),
  }
}
