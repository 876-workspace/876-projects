/**
 * The part of a plan's price that some work used. It is an estimate: usage
 * that was not captured for the account makes every share too large.
 */
import type { SubscriptionShare } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { canSeeMoney, type UsageMoneyViewer } from './delivery.fleet-access.js'
import type { SubscriptionWork } from './delivery.usage-aggregate.js'
import { utcDay } from './delivery.usage-daily.js'
import { ZERO } from './delivery.usage-money.js'

const DAY = 86_400

/** What a subscription cost from a moment on; the history holds one per change. */
export type SubscriptionTerms = {
  changedAt: bigint
  priceAmount: Prisma.Decimal
  currency: string
  /** `day`, `week`, `month` or `year`. */
  period: string
  startedAt: bigint
}

export type SharedSubscription = {
  id: string
  planName: string
  startedAt: bigint
  renewsAt: bigint | null
  renew: boolean
  cancelledAt: bigint | null
  /** Oldest first, and never empty. */
  terms: SubscriptionTerms[]
}

export type BilledPeriod = {
  subscriptionId: string
  planName: string
  /** The first second of the period, and the first after it. */
  start: number
  end: number
  price: Prisma.Decimal
  currency: string
}

const dayOf = (seconds: bigint | number) =>
  Math.floor(Number(seconds) / DAY) * DAY

/** The start of the period with this number; a shorter month uses its last day. */
function periodStart(first: number, period: string, index: number): number {
  if (period === 'day') return first + index * DAY
  if (period === 'week') return first + index * 7 * DAY
  const from = new Date(first * 1000)
  const months = from.getUTCMonth() + index * (period === 'year' ? 12 : 1)
  const lastDay = new Date(
    Date.UTC(from.getUTCFullYear(), months + 1, 0)
  ).getUTCDate()
  return (
    Date.UTC(
      from.getUTCFullYear(),
      months,
      Math.min(from.getUTCDate(), lastDay)
    ) / 1000
  )
}

function periodIndex(first: number, period: string, day: number): number {
  if (period === 'day') return Math.floor((day - first) / DAY)
  if (period === 'week') return Math.floor((day - first) / (7 * DAY))
  const from = new Date(first * 1000)
  const to = new Date(day * 1000)
  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    to.getUTCMonth() -
    from.getUTCMonth()
  const index = period === 'year' ? Math.floor(months / 12) : months
  return periodStart(first, period, index) > day ? index - 1 : index
}

function termsAt(
  subscription: SharedSubscription,
  day: number
): SubscriptionTerms {
  return (
    subscription.terms.findLast((terms) => dayOf(terms.changedAt) <= day) ??
    subscription.terms[0]!
  )
}

/** The paid period that a moment falls into; the newest subscription wins. */
export function billedPeriodAt(
  subscriptions: readonly SharedSubscription[],
  observedAt: bigint
): BilledPeriod | null {
  const day = dayOf(observedAt)
  let current: SharedSubscription | null = null
  for (const subscription of subscriptions) {
    if (dayOf(subscription.startedAt) > day) continue
    if (
      subscription.cancelledAt !== null &&
      dayOf(subscription.cancelledAt) < day
    )
      continue
    if (
      !subscription.renew &&
      subscription.renewsAt !== null &&
      dayOf(subscription.renewsAt) <= day
    )
      continue
    if (!current || subscription.startedAt > current.startedAt)
      current = subscription
  }
  if (!current) return null
  const terms = termsAt(current, day)
  const first = dayOf(terms.startedAt)
  const index = periodIndex(first, terms.period, day)
  const start = periodStart(first, terms.period, index)
  // A change in the middle of a period is charged from the next one.
  const atStart = termsAt(current, start)
  const charged = atStart.period === terms.period ? atStart : terms
  return {
    subscriptionId: current.id,
    planName: current.planName,
    start,
    end: periodStart(first, terms.period, index + 1),
    price: charged.priceAmount,
    currency: charged.currency,
  }
}

export type PeriodUse = {
  period: BilledPeriod
  work: Prisma.Decimal
  account: Prisma.Decimal
}

/** Price x work / account for each period, added. Null when nothing can be divided. */
export function shareOfPeriods(
  uses: readonly PeriodUse[]
): { amount: Prisma.Decimal; currency: string } | null {
  const divisible = uses.filter((use) => use.account.gt(0))
  const currency = divisible[0]?.period.currency
  if (
    currency === undefined ||
    divisible.some((use) => use.period.currency !== currency)
  )
    return null
  return {
    amount: divisible.reduce(
      (sum, use) => sum.add(use.period.price.mul(use.work).div(use.account)),
      ZERO
    ),
    currency,
  }
}

async function subscriptionsOf(
  tenantId: string,
  accountIds: string[]
): Promise<Map<string, SharedSubscription[]>> {
  const rows = await prisma.subscription.findMany({
    where: { tenantId, accountId: { in: accountIds } },
    include: {
      plan: { select: { name: true } },
      history: { orderBy: { revision: 'asc' } },
    },
  })
  const byAccount = new Map<string, SharedSubscription[]>()
  for (const row of rows) {
    const list = byAccount.get(row.accountId) ?? []
    list.push({
      id: row.id,
      planName: row.plan.name,
      startedAt: row.startedAt,
      renewsAt: row.renewsAt,
      renew: row.renew,
      cancelledAt: row.cancelledAt,
      terms:
        row.history.length > 0
          ? row.history
          : [{ ...row, changedAt: row.createdAt }],
    })
    byAccount.set(row.accountId, list)
  }
  return byAccount
}

/**
 * The share of some work, over every subscription account that it ran on. Null
 * without a subscription or a price, and for a viewer who may not see it.
 */
export async function subscriptionShareOf(input: {
  tenantId: string
  work: readonly SubscriptionWork[]
  viewer: UsageMoneyViewer
}): Promise<SubscriptionShare | null> {
  const { tenantId, work, viewer } = input
  const accountIds = [...new Set(work.map(({ accountId }) => accountId))]
  if (accountIds.length === 0) return null
  const accounts = await prisma.account.findMany({
    where: { tenantId, id: { in: accountIds } },
    select: { id: true, ownerUserId: true },
  })
  if (accounts.some((account) => !canSeeMoney(viewer, account))) return null

  const subscriptions = await subscriptionsOf(tenantId, accountIds)
  const uses = new Map<
    string,
    { accountId: string; period: BilledPeriod; work: SubscriptionWork[] }
  >()
  for (const part of work) {
    const period = billedPeriodAt(
      subscriptions.get(part.accountId) ?? [],
      BigInt(Date.parse(part.day) / 1000)
    )
    if (!period) continue
    const key = `${period.subscriptionId}:${period.start}`
    const use = uses.get(key)
    if (use) use.work.push(part)
    else uses.set(key, { accountId: part.accountId, period, work: [part] })
  }
  if (uses.size === 0) return null

  // Everything captured for the account in each period; a period has whole days.
  const captured = [...uses.values()].map(({ accountId, period }) => ({
    tenantId,
    accountId,
    funding: 'subscription',
    apiValue: { not: null },
    day: { gte: utcDay(period.start), lt: utcDay(period.end) },
  }))
  const shares: PeriodUse[] = []
  let accountValue = ZERO
  let currency: string | null = null
  for (const [index, { period, work: parts }] of [...uses.values()].entries()) {
    const totals = await prisma.usageDailyTotal.groupBy({
      by: ['apiValueCurrency'],
      where: captured[index]!,
      _sum: { apiValue: true },
    })
    const total = totals[0]
    // Amounts in different currencies cannot be divided.
    if (
      totals.length !== 1 ||
      !total?._sum.apiValue ||
      parts.some((part) => part.currency !== total.apiValueCurrency) ||
      (currency !== null && currency !== total.apiValueCurrency)
    )
      return null
    currency = total.apiValueCurrency
    accountValue = accountValue.add(total._sum.apiValue)
    shares.push({
      period,
      work: parts.reduce((sum, part) => sum.add(part.apiValue), ZERO),
      account: total._sum.apiValue,
    })
  }
  const share = shareOfPeriods(shares)
  if (!share || currency === null) return null
  const incomplete = await prisma.executionUsage.count({
    where: {
      tenantId,
      completeness: { not: 'complete' },
      execution: { usageDailyTotals: { some: { OR: captured } } },
    },
  })
  const plans = new Set([...uses.values()].map(({ period }) => period.planName))
  return {
    amount: share.amount.toFixed(),
    currency: share.currency,
    planName: plans.size === 1 ? [...plans][0]! : null,
    accountApiValue: accountValue.toFixed(),
    accountApiValueCurrency: currency,
    accountIncompleteExecutions: incomplete,
  }
}
