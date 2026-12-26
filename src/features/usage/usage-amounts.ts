import type { UsageFigures } from '@876/projects/contracts'

export const API_PRICE_LABEL = 'API-price value'
export const API_PRICE_TOOLTIP =
  "List price on the developer's API for these tokens. Not your subscription bill."

/** The money of some work. The API-price value and what was paid are never added. */
export type UsageAmounts = Pick<
  UsageFigures,
  | 'apiValue'
  | 'currency'
  | 'unpricedRequests'
  | 'cash'
  | 'cashCurrency'
  | 'cashState'
  | 'cacheSavings'
>

export const NO_AMOUNTS: UsageAmounts = {
  apiValue: null,
  currency: null,
  unpricedRequests: 0,
  cash: null,
  cashCurrency: null,
  cashState: 'unknown',
  cacheSavings: null,
}

/** Rounds an amount to show it. Accepts the exact decimal text of the API. */
export function formatAmount(
  amount: number | string | null,
  currency: string | null = 'USD'
): string | null {
  const value = amount === null || amount === '' ? NaN : Number(amount)
  if (!Number.isFinite(value)) return null
  const code = (currency ?? 'USD').toUpperCase()
  const symbol = code === 'USD' ? '$' : `${code} `
  if (value === 0) return `${symbol}0.00`
  const size = Math.abs(value)
  return `${value < 0 ? '-' : ''}${symbol}${size.toFixed(size < 0.01 ? 4 : 2)}`
}

export function formatApiValue(amounts: UsageAmounts): string | null {
  return formatAmount(amounts.apiValue, amounts.currency)
}

/** What was paid beyond a subscription, when that is more than nothing. */
export function paidAmount(
  amounts: UsageAmounts
): { label: 'Paid' | 'Paid (estimated)'; amount: string } | null {
  if (amounts.cash === null || Number(amounts.cash) === 0) return null
  const amount = formatAmount(amounts.cash, amounts.cashCurrency)
  if (amount === null) return null
  return {
    label: amounts.cashState === 'billed' ? 'Paid' : 'Paid (estimated)',
    amount,
  }
}

/** Says how much the API-price value leaves out. */
export function unpricedNote(requests: number): string | null {
  if (requests <= 0) return null
  return requests === 1
    ? '1 request has no price and is not included.'
    : `${requests} requests have no price and are not included.`
}
