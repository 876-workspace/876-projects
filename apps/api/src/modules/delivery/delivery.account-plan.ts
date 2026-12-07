import { z } from 'zod'
import type { AccountPlanSummary } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { normalizeAliasKey } from './delivery.plan-catalog-service.js'

export type AccountPlanDb = Pick<Prisma.TransactionClient, 'aiPlan'>

const accountPlanSelect = {
  id: true,
  providerKey: true,
  key: true,
  name: true,
  prices: true,
  buckets: true,
} as const

export type AccountPlanRow = {
  id: string
  providerKey: string
  key: string
  name: string
  prices: unknown
  buckets: unknown
}

/**
 * Canonical mapping from detected `(providerKey, planLabel)` to shared catalogue
 * `AiPlan.key`. Explicit `null` means the label is recognized as having no
 * catalogue plan (`planId` stays null while `planLabel` is kept).
 */
export const PLAN_KEY_BY_PROVIDER_LABEL: Readonly<
  Record<string, Readonly<Record<string, string | null>>>
> = {
  anthropic: {
    pro: 'claude-pro',
    max: 'claude-max',
    ultra: 'claude-ultra',
    team: 'claude-team-standard',
  },
  openai: {
    go: 'chatgpt-go',
    plus: 'chatgpt-plus',
    'pro-100': 'chatgpt-pro-100',
    'pro-200': 'chatgpt-pro-200',
    'pro-500': 'chatgpt-pro-500',
    pro: 'chatgpt-pro-200',
  },
  google: {
    plus: 'google-ai-plus',
    pro: 'google-ai-pro',
    ultra: 'google-ai-ultra-5x',
    free: null,
  },
}

const rawPriceSchema = z.object({
  amount: z.string(),
  currency: z.string(),
  period: z.string(),
})

const rawBucketSchema = z.object({
  key: z.string(),
  windowMinutes: z.number().int().positive().nullable().default(null),
  notes: z.string().nullable().default(null),
})

/**
 * Maps a `(providerKey, planLabel)` pair to a shared catalogue plan key.
 * Returns `null` when the pair is explicitly unmapped (no catalogue plan),
 * and `undefined` when it is not in the static table (eligible for alias lookup).
 */
export function mapAccountPlanKey(
  providerKey: string,
  planLabel: string
): string | null | undefined {
  const provider = providerKey.trim().toLowerCase()
  const label = normalizeAliasKey(planLabel)
  const providerMap = PLAN_KEY_BY_PROVIDER_LABEL[provider]
  if (!providerMap || !Object.prototype.hasOwnProperty.call(providerMap, label)) {
    return undefined
  }
  return providerMap[label]
}

/** Projects a stored `AiPlan` row into the compact fleet account plan summary. */
export function serializeAccountPlanSummary(
  row: AccountPlanRow
): AccountPlanSummary {
  const parsedPrices = z.array(rawPriceSchema).safeParse(row.prices)
  const parsedBuckets = z.array(rawBucketSchema).safeParse(row.buckets)
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    prices: parsedPrices.success
      ? parsedPrices.data.map(({ amount, currency, period }) => ({
          amount,
          currency,
          period,
        }))
      : [],
    buckets: parsedBuckets.success
      ? parsedBuckets.data.map(({ key, windowMinutes, notes }) => ({
          key,
          windowMinutes,
          notes,
        }))
      : [],
  }
}

/**
 * Resolves an account's `(providerKey, planLabel)` to a shared catalogue
 * `AiPlan` (`tenantId: null`), checking the canonical table first and falling
 * back to an `AiPlanAlias` match on the normalized label.
 */
export async function resolveAccountPlan(
  input: {
    providerKey: string
    planLabel: string | null | undefined
  },
  db: AccountPlanDb = prisma
): Promise<AccountPlanSummary | null> {
  if (!input.planLabel) return null
  const providerKey = input.providerKey.trim().toLowerCase()
  const normalizedLabel = normalizeAliasKey(input.planLabel)
  if (!providerKey || !normalizedLabel) return null

  const mappedKey = mapAccountPlanKey(providerKey, normalizedLabel)
  if (mappedKey === null) return null

  const aliasCandidates = [normalizedLabel]
  if (mappedKey !== undefined) {
    const byKey = await db.aiPlan.findFirst({
      where: { tenantId: null, providerKey, key: mappedKey },
      select: accountPlanSelect,
    })
    if (byKey) return serializeAccountPlanSummary(byKey)
    const keyAsAlias = normalizeAliasKey(mappedKey.replace(/-/g, ' '))
    if (keyAsAlias && !aliasCandidates.includes(keyAsAlias)) {
      aliasCandidates.push(keyAsAlias)
    }
  }

  const byAlias = await db.aiPlan.findFirst({
    where: {
      tenantId: null,
      providerKey,
      aliases: {
        some: {
          aliasKey:
            aliasCandidates.length === 1
              ? aliasCandidates[0]
              : { in: aliasCandidates },
        },
      },
    },
    select: accountPlanSelect,
  })
  return byAlias ? serializeAccountPlanSummary(byAlias) : null
}

/** Batch-loads visible catalogue plans (`tenantId` or shared) keyed by `AiPlan.id`. */
export async function loadAccountPlansByIds(
  tenantId: string,
  planIds: readonly string[],
  db: AccountPlanDb = prisma
): Promise<Map<string, AccountPlanSummary>> {
  const uniqueIds = [...new Set(planIds.filter(Boolean))]
  if (uniqueIds.length === 0) return new Map()
  const rows = await db.aiPlan.findMany({
    where: {
      id: { in: uniqueIds },
      OR: [{ tenantId }, { tenantId: null }],
    },
    select: accountPlanSelect,
  })
  return new Map(rows.map((row) => [row.id, serializeAccountPlanSummary(row)]))
}
