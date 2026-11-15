import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type Db = Prisma.TransactionClient

export type AiPlanRow = Prisma.AiPlanGetPayload<{
  include: { aliases: true }
}>

export type AiPlanFields = {
  modelDeveloperKey?: string | null
  name?: string
  kind?: string
  status?: string
  prices?: Prisma.InputJsonValue
  buckets?: Prisma.InputJsonValue
  trainsOnInputsByDefault?: boolean | null
  optOutAvailable?: boolean | null
  zeroRetentionAvailable?: boolean | null
  supersedesPlanId?: string | null
  effectiveFrom?: bigint | null
  effectiveTo?: bigint | null
  sourceUrl?: string | null
  checkedAt?: bigint | null
  notes?: string | null
}

export function inTransaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(work, { maxWait: 10_000, timeout: 60_000 })
}

export function findPlanByKey(
  db: Db,
  tenantId: string,
  providerKey: string,
  key: string
): Promise<AiPlanRow | null> {
  return db.aiPlan.findUnique({
    where: { tenantId_providerKey_key: { tenantId, providerKey, key } },
    include: { aliases: { orderBy: { createdAt: 'asc' } } },
  })
}

export function findPlanById(
  db: Db,
  tenantId: string,
  id: string
): Promise<AiPlanRow | null> {
  return db.aiPlan.findFirst({
    where: { tenantId, id },
    include: { aliases: { orderBy: { createdAt: 'asc' } } },
  })
}

export function retrievePlan(
  tenantId: string,
  id: string
): Promise<AiPlanRow | null> {
  return findPlanById(prisma, tenantId, id)
}

export function listPlans(
  tenantId: string,
  filters: {
    providerKey?: string
    kind?: string
    status?: string
    name?: string
    aliasKey?: string
  }
): Promise<AiPlanRow[]> {
  return prisma.aiPlan.findMany({
    where: {
      tenantId,
      ...(filters.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.name && filters.aliasKey
        ? {
            OR: [
              { name: { equals: filters.name, mode: 'insensitive' as const } },
              { aliases: { some: { aliasKey: filters.aliasKey } } },
            ],
          }
        : {}),
    },
    include: { aliases: { orderBy: { createdAt: 'asc' } } },
    orderBy: [{ providerKey: 'asc' }, { createdAt: 'asc' }],
  })
}

export function createPlan(
  db: Db,
  params: AiPlanFields & {
    id: string
    tenantId: string
    providerKey: string
    key: string
    name: string
    kind: string
    now: bigint
  }
): Promise<AiPlanRow> {
  const { now, ...fields } = params
  return db.aiPlan.create({
    data: { ...fields, createdAt: now, updatedAt: now },
    include: { aliases: { orderBy: { createdAt: 'asc' } } },
  })
}

export function updatePlan(
  db: Db,
  id: string,
  fields: AiPlanFields,
  now: bigint
): Promise<AiPlanRow> {
  return db.aiPlan.update({
    where: { id },
    data: { ...fields, updatedAt: now },
    include: { aliases: { orderBy: { createdAt: 'asc' } } },
  })
}

export async function addAliases(
  db: Db,
  params: {
    tenantId: string
    planId: string
    aliases: { id: string; alias: string; aliasKey: string }[]
    now: bigint
  }
): Promise<void> {
  if (params.aliases.length === 0) return
  await db.aiPlanAlias.createMany({
    data: params.aliases.map((entry) => ({
      id: entry.id,
      tenantId: params.tenantId,
      planId: params.planId,
      alias: entry.alias,
      aliasKey: entry.aliasKey,
      createdAt: params.now,
    })),
    skipDuplicates: true,
  })
}
