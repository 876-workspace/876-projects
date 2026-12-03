import type { DiscoveredModelSource } from '@876/projects/ai-runtime'
import type { CatalogListFilters } from './ai-catalog.repository.js'
import { db } from './ai-catalog.transaction-repository.js'

export const DISCOVERED_SOURCE_PRECEDENCE: Readonly<
  Record<DiscoveredModelSource, number>
> = {
  probe: 3,
  launch: 2,
  config: 1,
}

function discoveredSourceRank(source: string): number {
  switch (source) {
    case 'probe':
      return DISCOVERED_SOURCE_PRECEDENCE.probe
    case 'launch':
      return DISCOVERED_SOURCE_PRECEDENCE.launch
    case 'config':
      return DISCOVERED_SOURCE_PRECEDENCE.config
    default:
      return 0
  }
}

export function higherPrecedenceDiscoveredSource(
  existingSource: string | null | undefined,
  incomingSource: string
): string {
  if (!existingSource) return incomingSource
  return discoveredSourceRank(existingSource) >
    discoveredSourceRank(incomingSource)
    ? existingSource
    : incomingSource
}

export async function findMachineForTenant(
  tenantId: string,
  machineId: string
) {
  return db().machine.findUnique({
    where: { tenantId_id: { tenantId, id: machineId } },
    select: { id: true },
  })
}

export async function upsertDiscoveredHarnessModel(data: {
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
  firstSeenAt: bigint
  lastSeenAt: bigint
  createdAt: bigint
  updatedAt: bigint
}) {
  const where = {
    tenantId_machineId_harnessKey_accountRef_rawModelIdentifier: {
      tenantId: data.tenantId,
      machineId: data.machineId,
      harnessKey: data.harnessKey,
      accountRef: data.accountRef,
      rawModelIdentifier: data.rawModelIdentifier,
    },
  }
  const existing = await db().aiDiscoveredHarnessModel.findUnique({
    where,
    select: {
      source: true,
      lastSeenAt: true,
    },
  })
  const source = higherPrecedenceDiscoveredSource(existing?.source, data.source)
  const lastSeenAt =
    existing && existing.lastSeenAt > data.lastSeenAt
      ? existing.lastSeenAt
      : data.lastSeenAt

  return db().aiDiscoveredHarnessModel.upsert({
    where,
    create: {
      ...data,
      status: 'active',
    },
    update: {
      canonicalModelKey: data.canonicalModelKey,
      observationId: data.observationId,
      source,
      harnessVersion: data.harnessVersion,
      loginFingerprint: data.loginFingerprint,
      ...(data.configLocation !== null
        ? { configLocation: data.configLocation }
        : {}),
      status: 'active',
      lastSeenAt,
      updatedAt: data.updatedAt,
    },
  })
}

export async function markMissingDiscoveredHarnessModels(input: {
  tenantId: string
  machineId: string
  harnessKey: string
  accountRef: string
  activeRawModelIdentifiers: string[]
  harnessVersion: string | null
  loginFingerprint: string | null
  now: bigint
}): Promise<number> {
  if (input.activeRawModelIdentifiers.length === 0) return 0
  const candidates = await db().aiDiscoveredHarnessModel.findMany({
    where: {
      tenantId: input.tenantId,
      machineId: input.machineId,
      harnessKey: input.harnessKey,
      accountRef: input.accountRef,
      status: 'active',
      rawModelIdentifier: { notIn: input.activeRawModelIdentifiers },
    },
    select: {
      id: true,
      source: true,
      harnessVersion: true,
      loginFingerprint: true,
    },
  })
  const idsToMarkMissing = candidates
    .filter(
      (row) =>
        row.source === 'probe' ||
        (row.harnessVersion ?? null) !== input.harnessVersion ||
        (row.loginFingerprint ?? null) !== input.loginFingerprint
    )
    .map((row) => row.id)
  if (idsToMarkMissing.length === 0) return 0
  const result = await db().aiDiscoveredHarnessModel.updateMany({
    where: { id: { in: idsToMarkMissing } },
    data: {
      status: 'missing',
      updatedAt: input.now,
    },
  })
  return result.count
}

export async function listDiscoveredHarnessModelsFiltered(
  filters: CatalogListFilters & { tenantId: string }
) {
  const andConditions = []
  if (filters.modelKey) {
    andConditions.push({
      OR: [
        { canonicalModelKey: filters.modelKey },
        { rawModelIdentifier: filters.modelKey },
      ],
    })
  }
  if (filters.q) {
    andConditions.push({
      OR: [
        {
          rawModelIdentifier: {
            contains: filters.q,
            mode: 'insensitive' as const,
          },
        },
        {
          canonicalModelKey: {
            contains: filters.q,
            mode: 'insensitive' as const,
          },
        },
      ],
    })
  }
  return db().aiDiscoveredHarnessModel.findMany({
    where: {
      tenantId: filters.tenantId,
      ...(filters.machineId ? { machineId: filters.machineId } : {}),
      ...(filters.accountRef ? { accountRef: filters.accountRef } : {}),
      ...(filters.harnessKey ? { harnessKey: filters.harnessKey } : {}),
      ...(filters.source ? { source: filters.source } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    },
    orderBy: [
      { harnessKey: 'asc' },
      { machineId: 'asc' },
      { accountRef: 'asc' },
      { rawModelIdentifier: 'asc' },
      { id: 'asc' },
    ],
    take: Math.min(filters.limit ?? 100, 200) + 1,
    ...(filters.startingAfter
      ? { cursor: { id: filters.startingAfter }, skip: 1 }
      : {}),
  })
}

export async function backfillDiscoveredModelsForResolution(input: {
  tenantId: string
  observationId: string
  harnessKey: string | null
  rawModelIdentifier: string
  canonicalModelKey: string
  now: bigint
}) {
  return db().aiDiscoveredHarnessModel.updateMany({
    where: {
      tenantId: input.tenantId,
      canonicalModelKey: null,
      OR: [
        { observationId: input.observationId },
        ...(input.harnessKey
          ? [
              {
                harnessKey: input.harnessKey,
                rawModelIdentifier: input.rawModelIdentifier,
              },
            ]
          : []),
      ],
    },
    data: {
      canonicalModelKey: input.canonicalModelKey,
      updatedAt: input.now,
    },
  })
}
