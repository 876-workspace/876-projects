import type { TokenCounts, UsageFigures } from '@876/projects'
import { addCounts, addTokenCounts, emptyTokenCounts } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { canSeeMoney, type UsageMoneyViewer } from './delivery.fleet-access.js'
import {
  groupCompleteness,
  type UsageState,
} from './delivery.usage-completeness.js'
import {
  addMoney,
  type MoneyTotals,
  type RequestMoney,
  type UsageRecordRow,
} from './delivery.usage-money.js'

/** The owners of the accounts in a set of records. */
export type AccountOwners = ReadonlyMap<string, { ownerUserId: string | null }>

/** What is added up for one group of records. */
export type WorkUsage = {
  tokens: TokenCounts
  webSearchRequests: number | null
  requests: number
  executionIds: Set<string>
  money: RequestMoney[]
  /** A record whose payment this viewer may not see is among them. */
  restricted: boolean
}

export function emptyWork(): WorkUsage {
  return {
    tokens: emptyTokenCounts(),
    webSearchRequests: null,
    requests: 0,
    executionIds: new Set(),
    money: [],
    restricted: false,
  }
}

/**
 * Whether the payment of a record is hidden from the viewer. A charge without
 * an account has no owner to show it to, so only an administrator sees it.
 */
export function hidesPayment(
  viewer: UsageMoneyViewer,
  record: Pick<UsageRecordRow, 'accountId' | 'funding'>,
  owners: AccountOwners
): boolean {
  if (record.accountId === null)
    return (
      !viewer.all && record.funding !== 'unknown' && record.funding !== 'local'
    )
  return !canSeeMoney(
    viewer,
    owners.get(record.accountId) ?? { ownerUserId: null }
  )
}

export function addWork(
  work: WorkUsage,
  record: UsageRecordRow,
  money: RequestMoney,
  hidden: boolean
): void {
  addTokenCounts(work.tokens, record)
  work.webSearchRequests = addCounts(
    work.webSearchRequests,
    record.webSearchRequests
  )
  work.requests += 1
  work.executionIds.add(record.executionId)
  work.money.push(money)
  if (hidden) work.restricted = true
}

export function cacheHitRateOf(
  inputTokens: number | null,
  cachedInputTokens: number | null
): number | null {
  if (!inputTokens || cachedInputTokens === null) return null
  return new Prisma.Decimal(cachedInputTokens).div(inputTokens).toNumber()
}

const amount = (value: Prisma.Decimal | null) => value?.toFixed() ?? null

/**
 * The figures of a group as every reader gets them. A payment that is partly
 * hidden is hidden whole, because the visible part would reveal the rest.
 */
export function figuresOf(
  work: Omit<WorkUsage, 'money'>,
  money: MoneyTotals,
  states: readonly UsageState[]
): UsageFigures {
  return {
    ...work.tokens,
    webSearchRequests: work.webSearchRequests,
    requests: work.requests,
    executions: work.executionIds.size,
    ...groupCompleteness(states),
    apiValue: amount(money.apiValue),
    currency: money.currency,
    unpricedRequests: money.unpricedRequests,
    missingRates: money.missingRates,
    cash: work.restricted ? null : amount(money.cash),
    cashCurrency: work.restricted ? null : money.cashCurrency,
    cashState: work.restricted ? 'unknown' : money.cashState,
    unknownFundingRequests: money.unknownFundingRequests,
    restricted: work.restricted,
    cacheHitRate: cacheHitRateOf(
      work.tokens.inputTokens,
      work.tokens.cachedInputTokens
    ),
    cacheSavings: amount(money.cacheSavings),
  }
}

export { addMoney }
