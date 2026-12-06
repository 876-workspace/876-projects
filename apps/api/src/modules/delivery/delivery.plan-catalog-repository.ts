import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type Db = Prisma.TransactionClient

const planInclude = {
  aliases: { orderBy: { createdAt: 'asc' } },
  families: { orderBy: { createdAt: 'asc' } },
} as const

export type AiPlanRow = Prisma.AiPlanGetPayload<{
  include: typeof planInclude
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

/** Serializes concurrent shared-plan seed transactions on Postgres. */
export async function lockPlanSeed(db: Db): Promise<void> {
  if (typeof db.$executeRaw === 'function') {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(789, 2)`
  }
}

export function findPlanByKey(
  db: Db,
  tenantId: string | null,
  providerKey: string,
  key: string
): Promise<AiPlanRow | null> {
  if (tenantId === null) {
    return db.aiPlan.findFirst({
      where: { tenantId: null, providerKey, key },
      include: planInclude,
    })
  }
  return db.aiPlan.findUnique({
    where: { tenantId_providerKey_key: { tenantId, providerKey, key } },
    include: planInclude,
  })
}

export function findSharedPlanByKey(
  providerKey: string,
  key: string,
  db: Db | typeof prisma = prisma
): Promise<AiPlanRow | null> {
  return db.aiPlan.findFirst({
    where: { tenantId: null, providerKey, key },
    include: planInclude,
  })
}

export function findPlanById(
  db: Db,
  tenantId: string,
  id: string
): Promise<AiPlanRow | null> {
  return db.aiPlan.findFirst({
    where: {
      id,
      OR: [{ tenantId }, { tenantId: null }],
    },
    include: planInclude,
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
  const andFilters: Prisma.AiPlanWhereInput[] = [
    { OR: [{ tenantId }, { tenantId: null }] },
  ]
  if (filters.name && filters.aliasKey) {
    andFilters.push({
      OR: [
        { name: { equals: filters.name, mode: 'insensitive' as const } },
        { aliases: { some: { aliasKey: filters.aliasKey } } },
      ],
    })
  }
  return prisma.aiPlan.findMany({
    where: {
      AND: andFilters,
      ...(filters.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    include: planInclude,
    orderBy: [{ providerKey: 'asc' }, { createdAt: 'asc' }],
  })
}

export function listSharedPlans(
  db: Db | typeof prisma = prisma
): Promise<AiPlanRow[]> {
  return db.aiPlan.findMany({
    where: { tenantId: null },
    include: planInclude,
    orderBy: [{ providerKey: 'asc' }, { createdAt: 'asc' }],
  })
}

export function findTenantPlansMatchingKey(
  providerKey: string,
  key: string,
  db: Db | typeof prisma = prisma
): Promise<AiPlanRow[]> {
  return db.aiPlan.findMany({
    where: {
      tenantId: { not: null },
      providerKey,
      key,
    },
    include: planInclude,
    orderBy: { createdAt: 'asc' },
  })
}

export async function findFamilyNamesByKeys(
  familyKeys: string[],
  db: Db | typeof prisma = prisma
): Promise<Map<string, string>> {
  const unique = [...new Set(familyKeys)]
  if (unique.length === 0) return new Map()
  const rows = await db.aiModelFamily.findMany({
    where: { key: { in: unique } },
    select: { key: true, name: true },
  })
  return new Map(rows.map((row) => [row.key, row.name]))
}

export function createPlan(
  db: Db,
  params: AiPlanFields & {
    id: string
    tenantId: string | null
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
    include: planInclude,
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
    include: planInclude,
  })
}

export async function addAliases(
  db: Db,
  params: {
    tenantId: string | null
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

export async function replaceAliases(
  db: Db,
  params: {
    tenantId: string | null
    planId: string
    aliases: { id: string; alias: string; aliasKey: string }[]
    now: bigint
  }
): Promise<void> {
  await db.aiPlanAlias.deleteMany({ where: { planId: params.planId } })
  await addAliases(db, params)
}

export async function replacePlanFamilies(
  db: Db,
  params: {
    planId: string
    families: { id: string; familyKey: string; notes: string | null }[]
    now: bigint
  }
): Promise<void> {
  await db.aiPlanModelFamily.deleteMany({ where: { planId: params.planId } })
  if (params.families.length === 0) return
  await db.aiPlanModelFamily.createMany({
    data: params.families.map((entry) => ({
      id: entry.id,
      planId: params.planId,
      familyKey: entry.familyKey,
      notes: entry.notes,
      createdAt: params.now,
    })),
    skipDuplicates: true,
  })
}

export async function repointSubscriptions(
  db: Db,
  fromPlanId: string,
  toPlanId: string
): Promise<number> {
  const { count } = await db.subscription.updateMany({
    where: { planId: fromPlanId },
    data: { planId: toPlanId },
  })
  return count
}

export function countSubscriptionsForPlan(
  planId: string,
  db: Db | typeof prisma = prisma
): Promise<number> {
  return db.subscription.count({ where: { planId } })
}

export async function repointSupersessions(
  db: Db,
  fromPlanId: string,
  toPlanId: string
): Promise<void> {
  await db.aiPlan.updateMany({
    where: { supersedesPlanId: fromPlanId },
    data: { supersedesPlanId: toPlanId },
  })
}

export async function moveAliasesToSharedPlan(
  db: Db,
  fromPlanId: string,
  toPlanId: string,
  existingAliasKeys: Set<string>
): Promise<void> {
  const aliases = await db.aiPlanAlias.findMany({
    where: { planId: fromPlanId },
    orderBy: { createdAt: 'asc' },
  })
  for (const alias of aliases) {
    if (existingAliasKeys.has(alias.aliasKey)) {
      await db.aiPlanAlias.delete({ where: { id: alias.id } })
      continue
    }
    await db.aiPlanAlias.update({
      where: { id: alias.id },
      data: { planId: toPlanId, tenantId: null },
    })
    existingAliasKeys.add(alias.aliasKey)
  }
}

export async function deletePlan(db: Db, id: string): Promise<void> {
  await db.aiPlan.delete({ where: { id } })
}
