import type { TokenCounts, UsageFigures } from '@876/projects'
import { addCounts, addTokenCounts, emptyTokenCounts } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import {
  groupCompleteness,
  type UsageState,
} from './delivery.usage-completeness.js'
import { sumMoney, type MoneyTotals } from './delivery.usage-money.js'

/** Some usage that is already added up: a day of an execution, or more. */
export type UsagePart = {
  tokens: TokenCounts
  webSearchRequests: number | null
  money: MoneyTotals
}

export function sumParts(parts: readonly UsagePart[]): UsagePart {
  const tokens = emptyTokenCounts()
  let webSearchRequests: number | null = null
  for (const part of parts) {
    addTokenCounts(tokens, part.tokens)
    webSearchRequests = addCounts(webSearchRequests, part.webSearchRequests)
  }
  return {
    tokens,
    webSearchRequests,
    money: sumMoney(parts.map((part) => part.money)),
  }
}

export function cacheHitRateOf(
  inputTokens: number | null,
  cachedInputTokens: number | null
): number | null {
  if (!inputTokens || cachedInputTokens === null) return null
  return new Prisma.Decimal(cachedInputTokens).div(inputTokens).toNumber()
}

/** Amounts in one of several currencies. */
export type CurrencyAmounts = {
  currency: string
  apiValue: Prisma.Decimal | null
  cash: Prisma.Decimal | null
}

const amount = (value: Prisma.Decimal | null) => value?.toFixed() ?? null

/**
 * The figures of a group as every reader gets them. A payment that is partly
 * hidden is hidden whole, because the visible part would reveal the rest.
 */
export function figuresOf(
  { tokens, webSearchRequests, money }: UsagePart,
  states: Iterable<UsageState & { executions: number }>,
  restricted: boolean,
  currencies?: readonly CurrencyAmounts[]
): UsageFigures {
  const shown = currencies
    ?.map(({ currency, apiValue, cash }) => ({
      currency,
      apiValue: amount(apiValue),
      cash: restricted ? null : amount(cash),
    }))
    // The currency of a hidden payment is hidden too.
    .filter(({ apiValue, cash }) => apiValue !== null || cash !== null)
  return {
    ...tokens,
    webSearchRequests,
    requests: money.requests,
    ...groupCompleteness(states),
    apiValue: amount(money.apiValue),
    currency: money.currency,
    unpricedRequests: money.unpricedRequests,
    missingRates: money.missingRates,
    cash: restricted ? null : amount(money.cash),
    cashCurrency: restricted ? null : money.cashCurrency,
    cashState: restricted ? 'unknown' : money.cashState,
    unknownFundingRequests: money.unknownFundingRequests,
    restricted,
    cacheHitRate: cacheHitRateOf(tokens.inputTokens, tokens.cachedInputTokens),
    cacheSavings: amount(money.cacheSavings),
    ...(shown && shown.length > 1 ? { currencies: shown } : {}),
  }
}
