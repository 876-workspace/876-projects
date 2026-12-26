/**
 * The usage of one execution per UTC day. It is derived from the records, and
 * only the recompute of the execution writes it.
 */
import { addCounts, addTokenCounts, emptyTokenCounts } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import type { UsagePart } from './delivery.usage-figures.js'
import {
  addMoney,
  type MoneyTotals,
  type RequestMoney,
  type UsageRecordRow,
} from './delivery.usage-money.js'

export type UsageDailyRow = Omit<
  Prisma.UsageDailyTotalGetPayload<object>,
  'updatedAt'
>
type Tx = Prisma.TransactionClient

/** The UTC day of a moment, as YYYY-MM-DD. */
export const utcDay = (seconds: bigint | number) =>
  new Date(Number(seconds) * 1000).toISOString().slice(0, 10)

const big = (count: number | null) => (count === null ? null : BigInt(count))
const plain = (count: bigint | null) => (count === null ? null : Number(count))

/** A record that counts, with what it is worth and what was paid for it. */
export type ValuedRecord = { record: UsageRecordRow; money: RequestMoney }

/** The daily rows of one execution, from the records that count for it. */
export function dailyRowsOf(priced: readonly ValuedRecord[]): UsageDailyRow[] {
  const groups = new Map<string, ValuedRecord[]>()
  for (const item of priced) {
    const { record } = item
    const key = [
      utcDay(record.observedAt),
      record.modelKey ?? record.rawModel ?? 'unknown',
      record.accountId ?? '',
      record.funding,
    ].join('\0')
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return [...groups.values()].map((items) => {
    const { record: first } = items[0]!
    const tokens = emptyTokenCounts()
    let webSearchRequests: number | null = null
    for (const { record } of items) {
      addTokenCounts(tokens, record)
      webSearchRequests = addCounts(webSearchRequests, record.webSearchRequests)
    }
    const { currency, ...money } = addMoney(items.map((item) => item.money))
    return {
      tenantId: first.tenantId,
      day: utcDay(first.observedAt),
      executionId: first.executionId,
      modelLabel: first.modelKey ?? first.rawModel ?? 'unknown',
      accountId: first.accountId ?? '',
      funding: first.funding,
      runId: first.runId,
      projectId: first.projectId,
      harnessKey: first.harnessKey,
      inputTokens: big(tokens.inputTokens),
      cachedInputTokens: big(tokens.cachedInputTokens),
      cacheWrite5mTokens: big(tokens.cacheWrite5mTokens),
      cacheWrite1hTokens: big(tokens.cacheWrite1hTokens),
      outputTokens: big(tokens.outputTokens),
      reasoningTokens: big(tokens.reasoningTokens),
      webSearchRequests: big(webSearchRequests),
      ...money,
      apiValueCurrency: currency,
    }
  })
}

/** Columns that a daily row and a query over daily rows have in common. */
export type UsageTotalsRow = Pick<
  UsageDailyRow,
  | 'requests'
  | 'inputTokens'
  | 'cachedInputTokens'
  | 'cacheWrite5mTokens'
  | 'cacheWrite1hTokens'
  | 'outputTokens'
  | 'reasoningTokens'
  | 'webSearchRequests'
  | 'apiValue'
  | 'apiValueCurrency'
  | 'cacheSavings'
  | 'cash'
  | 'cashCurrency'
  | 'cashState'
  | 'billedCash'
  | 'unpricedRequests'
  | 'unknownFundingRequests'
  | 'missingRates'
>

export function partOf(row: UsageTotalsRow): UsagePart {
  return {
    tokens: {
      inputTokens: plain(row.inputTokens),
      cachedInputTokens: plain(row.cachedInputTokens),
      cacheWrite5mTokens: plain(row.cacheWrite5mTokens),
      cacheWrite1hTokens: plain(row.cacheWrite1hTokens),
      outputTokens: plain(row.outputTokens),
      reasoningTokens: plain(row.reasoningTokens),
    },
    webSearchRequests: plain(row.webSearchRequests),
    money: {
      requests: row.requests,
      apiValue: row.apiValue,
      currency: row.apiValueCurrency,
      cacheSavings: row.cacheSavings,
      cash: row.cash,
      cashCurrency: row.cashCurrency,
      cashState: row.cashState as MoneyTotals['cashState'],
      billedCash: row.billedCash,
      unpricedRequests: row.unpricedRequests,
      unknownFundingRequests: row.unknownFundingRequests,
      missingRates: row.missingRates as MoneyTotals['missingRates'],
    },
  }
}

const COLUMNS = [
  'day',
  'modelLabel',
  'accountId',
  'funding',
  'runId',
  'projectId',
  'harnessKey',
  'requests',
  'inputTokens',
  'cachedInputTokens',
  'cacheWrite5mTokens',
  'cacheWrite1hTokens',
  'outputTokens',
  'reasoningTokens',
  'webSearchRequests',
  'apiValue',
  'apiValueCurrency',
  'cacheSavings',
  'cash',
  'cashCurrency',
  'cashState',
  'billedCash',
  'unpricedRequests',
  'unknownFundingRequests',
  'missingRates',
] as const satisfies readonly (keyof UsageDailyRow)[]

/** A value as the database holds it: amounts have twelve decimals there. */
export const storedText = (value: unknown): string =>
  Prisma.Decimal.isDecimal(value) ? value.toFixed(12) : String(value)

const textOf = (row: UsageDailyRow) =>
  COLUMNS.map((column) => storedText(row[column])).join('\0')

/** The days on which the stored rows differ from what they should be. */
export function changedDays(
  stored: readonly UsageDailyRow[],
  rows: readonly UsageDailyRow[]
): Set<string> {
  const before = new Map(stored.map((row) => [textOf(row), row.day]))
  const after = new Map(rows.map((row) => [textOf(row), row.day]))
  return new Set([
    ...[...before].flatMap(([text, day]) => (after.has(text) ? [] : [day])),
    ...[...after].flatMap(([text, day]) => (before.has(text) ? [] : [day])),
  ])
}

/**
 * Replaces the days that changed, of every execution in `rows`. The caller
 * holds their locks.
 */
export async function replaceDailyRows(
  tx: Tx,
  input: {
    tenantId: string
    rows: ReadonlyMap<string, UsageDailyRow[]>
    updatedAt: bigint
  }
): Promise<void> {
  const { tenantId, rows, updatedAt } = input
  const stored = await tx.usageDailyTotal.findMany({
    where: { tenantId, executionId: { in: [...rows.keys()] } },
  })
  const storedOf = new Map<string, UsageDailyRow[]>()
  for (const row of stored) {
    const list = storedOf.get(row.executionId)
    if (list) list.push(row)
    else storedOf.set(row.executionId, [row])
  }
  const changed = [...rows].flatMap(([executionId, next]) => {
    const days = changedDays(storedOf.get(executionId) ?? [], next)
    return days.size === 0 ? [] : [{ executionId, days, next }]
  })
  if (changed.length === 0) return
  await tx.usageDailyTotal.deleteMany({
    where: {
      tenantId,
      OR: changed.map(({ executionId, days }) => ({
        executionId,
        day: { in: [...days] },
      })),
    },
  })
  await tx.usageDailyTotal.createMany({
    data: changed.flatMap(({ days, next }) =>
      next
        .filter((row) => days.has(row.day))
        .map((row) => ({ ...row, updatedAt }))
    ),
  })
}
