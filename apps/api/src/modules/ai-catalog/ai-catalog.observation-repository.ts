import { resolveHarnessKey } from '@876/projects/shared/ai-branding/index'
import type { CatalogListFilters } from './ai-catalog.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { extractImpliedEffort, splitEffortSuffix } from './ai-catalog.effort.js'
import {
  db,
  withCatalogTransaction,
} from './ai-catalog.transaction-repository.js'

async function findHarnessEffortFlag(harnessKey: string): Promise<boolean> {
  const exact = await db().aiHarness.findUnique({
    where: { key: harnessKey },
    select: { effortInModelId: true },
  })
  if (exact) return exact.effortInModelId
  const canonicalKey = resolveHarnessKey(harnessKey)
  if (canonicalKey === harnessKey) return false
  const canonical = await db().aiHarness.findUnique({
    where: { key: canonicalKey },
    select: { effortInModelId: true },
  })
  return canonical?.effortInModelId ?? false
}

async function resolveObservationImpliedEffort(observation: {
  harnessKey: string | null
  routeKey: string | null
  rawModelIdentifier: string
}): Promise<string | null> {
  if (!observation.harnessKey) return null
  const binding = await db().aiHarnessModel.findFirst({
    where: {
      harnessKey: observation.harnessKey,
      routeKey: observation.routeKey,
      rawModelIdentifier: observation.rawModelIdentifier,
    },
  })
  const fromBinding = extractImpliedEffort(binding)
  if (fromBinding) return fromBinding
  const hasEffortInModelId = await findHarnessEffortFlag(observation.harnessKey)
  if (!hasEffortInModelId) return null
  return splitEffortSuffix(observation.rawModelIdentifier)?.effort ?? null
}

export async function findObservationForTenant(tenantId: string, id: string) {
  return db().aiModelObservation.findFirst({ where: { tenantId, id } })
}

export async function saveObservationEnrichment(input: {
  id: string
  updatedAt: bigint
  metadata: unknown
  enrichment: Prisma.InputJsonValue
}) {
  const metadata =
    input.metadata &&
    typeof input.metadata === 'object' &&
    !Array.isArray(input.metadata)
      ? (input.metadata as Prisma.InputJsonObject)
      : {}
  return db().aiModelObservation.updateMany({
    where: {
      id: input.id,
      updatedAt: input.updatedAt,
      resolutionStatus: { in: ['unresolved', 'pending'] },
    },
    data: { metadata: { ...metadata, enrichment: input.enrichment } },
  })
}

export async function listReconciliationCandidates(
  limit: number,
  startingAfter?: string
) {
  return db().aiModelObservation.findMany({
    where: {
      tenantId: { not: null },
      resolutionStatus: { in: ['unresolved', 'pending'] },
    },
    orderBy: { id: 'asc' },
    take: limit,
    ...(startingAfter ? { cursor: { id: startingAfter }, skip: 1 } : {}),
  })
}

export async function findResolvedObservation(input: {
  tenantId: string
  normalizedIdentifier: string
  reportedProviderKey?: string | null
  harnessKey: string | null
  routeKey: string | null
}) {
  return db().aiModelObservation.findUnique({
    where: {
      tenantIdentity_normalizedIdentifier_harnessIdentity_routeIdentity_providerIdentity:
        {
          tenantIdentity: input.tenantId,
          normalizedIdentifier: input.normalizedIdentifier,
          harnessIdentity: input.harnessKey ?? '',
          routeIdentity: input.routeKey ?? '',
          providerIdentity: input.reportedProviderKey ?? '',
        },
    },
  })
}

export async function reconcileObservation(input: {
  tenantId: string
  id: string
  action: 'resolve' | 'reject' | 'reopen' | 'review'
  modelKey?: string
  note?: string
  now: bigint
}) {
  const work = async () => {
    const observation = await findObservationForTenant(input.tenantId, input.id)
    if (!observation) return null
    const model =
      input.action === 'resolve' && input.modelKey
        ? await db().aiModel.findUnique({ where: { key: input.modelKey } })
        : null
    if (input.action === 'resolve' && !model) return null
    const row = await db().aiModelObservation.update({
      where: { id: observation.id },
      data: {
        resolutionStatus:
          input.action === 'resolve'
            ? 'resolved'
            : input.action === 'reject'
              ? 'rejected'
              : input.action === 'review'
                ? 'pending'
                : 'unresolved',
        resolvedModelId: model?.id ?? null,
        resolvedModelKey: model?.key ?? null,
        resolvedAt:
          input.action === 'resolve' || input.action === 'reject'
            ? input.now
            : null,
        resolutionNote: input.note ?? null,
        updatedAt: input.now,
      },
    })
    let executionsUpdated = 0
    if (model && !observation.reportedProviderKey) {
      const baseWhere = {
        tenantId: input.tenantId,
        canonicalModelKey: null,
        harnessKey: observation.harnessKey,
        routeKey: observation.routeKey,
        OR: [
          { rawModelIdentifier: observation.rawModelIdentifier },
          {
            rawModelIdentifier: null,
            modelKey: observation.rawModelIdentifier,
          },
        ],
      }
      const modelData = {
        canonicalModelKey: model.key,
        modelFamily: model.familyKey,
        modelDeveloperOrgKey: model.developerOrgKey,
        modelProviderKey: model.providerKey,
      }
      const impliedEffort = await resolveObservationImpliedEffort(observation)
      if (impliedEffort) {
        const withBoth = await db().execution.updateMany({
          where: {
            ...baseWhere,
            reasoningCanonical: null,
            reasoningEffort: null,
          },
          data: {
            ...modelData,
            reasoningCanonical: impliedEffort,
            reasoningEffort: impliedEffort,
          },
        })
        const withCanonicalOnly = await db().execution.updateMany({
          where: {
            ...baseWhere,
            reasoningCanonical: null,
          },
          data: {
            ...modelData,
            reasoningCanonical: impliedEffort,
          },
        })
        const remaining = await db().execution.updateMany({
          where: baseWhere,
          data: modelData,
        })
        executionsUpdated =
          withBoth.count + withCanonicalOnly.count + remaining.count
      } else {
        const result = await db().execution.updateMany({
          where: baseWhere,
          data: modelData,
        })
        executionsUpdated = result.count
      }
    }
    return { observation: row, executionsUpdated }
  }
  return withCatalogTransaction(work)
}

export async function countAffectedExecutionsForObservations(
  tenantId: string,
  observations: ReadonlyArray<{
    id: string
    rawModelIdentifier: string
    harnessKey: string | null
    routeKey: string | null
    reportedProviderKey: string | null
  }>
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  const eligible = observations.filter((obs) => !obs.reportedProviderKey)
  if (eligible.length === 0) return counts

  const rawIds = [...new Set(eligible.map((obs) => obs.rawModelIdentifier))]
  const grouped = await db().execution.groupBy({
    by: ['harnessKey', 'routeKey', 'rawModelIdentifier', 'modelKey'],
    where: {
      tenantId,
      canonicalModelKey: null,
      OR: [
        { rawModelIdentifier: { in: rawIds } },
        { rawModelIdentifier: null, modelKey: { in: rawIds } },
      ],
    },
    _count: true,
  })

  for (const obs of eligible) {
    let total = 0
    for (const row of grouped) {
      if (row.harnessKey !== obs.harnessKey) continue
      if (row.routeKey !== obs.routeKey) continue
      const matchesIdentifier =
        row.rawModelIdentifier === obs.rawModelIdentifier ||
        (row.rawModelIdentifier === null &&
          row.modelKey === obs.rawModelIdentifier)
      if (!matchesIdentifier) continue
      total += typeof row._count === 'number' ? row._count : 0
    }
    counts.set(obs.id, total)
  }
  return counts
}

export async function listObservationsFiltered(
  filters: CatalogListFilters & { tenantId: string }
) {
  const rows = await db().aiModelObservation.findMany({
    where: {
      tenantId: filters.tenantId,
      ...(filters.status === 'needs-review'
        ? { resolutionStatus: { in: ['unresolved', 'pending'] } }
        : filters.status
          ? { resolutionStatus: filters.status }
          : {}),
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
    orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
  const counts = await countAffectedExecutionsForObservations(
    filters.tenantId,
    rows
  )
  return rows.map((row) => ({
    ...row,
    affectedExecutionCount: counts.get(row.id) ?? 0,
  }))
}

export async function findObservationRecord(
  tenantId: string | null,
  normalizedIdentifier: string,
  harnessKey: string | null,
  routeKey: string | null,
  reportedProviderKey: string | null = null
) {
  return db().aiModelObservation.findFirst({
    where: {
      tenantId,
      normalizedIdentifier,
      harnessKey,
      routeKey,
      reportedProviderKey,
    },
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
  const identity = {
    tenantIdentity: data.tenantId ?? '',
    normalizedIdentifier: data.normalizedIdentifier,
    harnessIdentity: data.harnessKey ?? '',
    routeIdentity: data.routeKey ?? '',
    providerIdentity: data.reportedProviderKey ?? '',
  }
  return db().aiModelObservation.upsert({
    where: {
      tenantIdentity_normalizedIdentifier_harnessIdentity_routeIdentity_providerIdentity:
        identity,
    },
    create: { ...data, ...identity, metadata: data.metadata ?? undefined },
    update: {
      lastSeenAt: data.lastSeenAt,
      occurrenceCount: { increment: 1 },
      updatedAt: data.updatedAt,
    },
  })
}
