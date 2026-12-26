/** Turns the usage summary of a range into the figures, columns and rows of the page. */
import {
  addAmounts,
  OTHER_USAGE_GROUP,
  totalTokens,
  type UsageFigures,
  type UsageSummary,
  type UsageSummaryGroup,
} from '@876/projects/contracts'

import { resolvePresenceIdentity } from '@/features/agents/presence/identity'

import {
  API_PRICE_LABEL,
  API_PRICE_TOOLTIP,
  formatAmount,
  formatCompactNumber,
} from '../usage-amounts'
import { shareChange, usageChange, type UsageChange } from '../usage-change'
import { shownFigures, words, type ShownFigure } from '../work-usage-model'
import {
  addDays,
  daysOf,
  type HistoryBreakdown,
  type HistoryMeasure,
  type HistoryView,
} from './usage-history-query'

/** From this many days on, a column is a week. */
const WEEKLY_FROM_DAYS = 91

/** What the API answered for a range, split by the breakdown. */
export type HistoryUsage = Pick<UsageSummary, 'total' | 'groups'> & {
  splitGroups: UsageSummaryGroup[]
}

type MoneyMeasure = Exclude<HistoryMeasure, 'tokens'>

/** The amounts of a measure, one for each currency. */
function amountsOf(
  figures: UsageFigures,
  measure: MoneyMeasure
): { amount: string; currency: string | null }[] {
  const [field, currency] =
    measure === 'paid'
      ? (['cash', figures.cashCurrency] as const)
      : (['apiValue', figures.currency] as const)
  const amount = figures[field]
  if (amount !== null) return [{ amount, currency }]
  return (figures.currencies ?? []).flatMap((entry) =>
    entry[field] === null
      ? []
      : [{ amount: entry[field], currency: entry.currency }]
  )
}

/** The value of a measure. Null when nobody knows it, which is not 0. */
export function measured(
  figures: UsageFigures,
  measure: HistoryMeasure,
  currency: string | null
): number | string | null {
  if (measure === 'tokens') return totalTokens(figures)
  // An amount without a currency is nothing in every currency.
  return (
    amountsOf(figures, measure).find(
      (entry) => entry.currency === null || entry.currency === currency
    )?.amount ?? null
  )
}

export const amountsText = (figures: UsageFigures, measure: MoneyMeasure) =>
  amountsOf(figures, measure)
    .map(({ amount, currency }) => formatAmount(amount, currency))
    .join(', ') || null

export const measuredText = (
  value: number | string,
  currency: string | null
): string =>
  typeof value === 'number'
    ? formatCompactNumber(value)
    : (formatAmount(value, currency) ?? '')

export const percentText = (share: number) => `${(share * 100).toFixed(1)}%`

/** The currencies that a measure has values in. */
export function currenciesOf(
  figures: UsageFigures,
  measure: HistoryMeasure
): string[] {
  if (measure === 'tokens') return []
  return amountsOf(figures, measure).flatMap(({ currency }) => currency ?? [])
}

export type HistoryFigure = Omit<ShownFigure, 'key'> & {
  key: string
  /** A share is between 0 and 1. */
  share?: true
  change: UsageChange | null
}

/** The figures of the range and how they moved. A money figure per currency. */
export function historyFigures(
  total: UsageFigures,
  previous: UsageFigures | null
): HistoryFigure[] {
  const money = (
    measure: MoneyMeasure,
    label: string,
    tooltip?: string
  ): HistoryFigure[] => {
    const amounts = amountsOf(total, measure)
    return (
      amounts.length > 0 ? amounts : [{ amount: null, currency: null }]
    ).map(({ amount, currency }) => ({
      key: `${measure}-${currency}`,
      label,
      ...(tooltip ? { tooltip } : {}),
      value: amount,
      currency,
      change: usageChange(
        amount,
        previous && measured(previous, measure, currency)
      ),
    }))
  }
  const paidLabel =
    shownFigures(total).find(({ key }) => key === 'paid')?.label ?? 'Paid'
  return [
    {
      key: 'tokens',
      label: 'Tokens',
      value: totalTokens(total),
      currency: null,
      change: usageChange(
        totalTokens(total),
        previous && totalTokens(previous)
      ),
    },
    ...money('api-value', API_PRICE_LABEL, API_PRICE_TOOLTIP),
    ...(total.restricted ? [] : money('paid', paidLabel)),
    {
      key: 'cache-hit-rate',
      label: 'Cache hit rate',
      value: total.cacheHitRate,
      currency: null,
      share: true,
      change: shareChange(total.cacheHitRate, previous?.cacheHitRate),
    },
  ]
}

export type HistorySeries = { key: string; label: string }

/** The largest first. What nobody knows is last, and equals keep their order. */
const byMeasure =
  (measure: HistoryMeasure, currency: string | null) =>
  (a: UsageFigures, b: UsageFigures) =>
    Number(measured(b, measure, currency) ?? -1) -
    Number(measured(a, measure, currency) ?? -1)

const SHOWN_GROUPS = 5

/** The keys that the answer splits each day by. */
const splitKeys = (usage: HistoryUsage) =>
  new Set(usage.groups.flatMap(({ split = [] }) => split.map(({ key }) => key)))

/** The groups of the chart, the largest first, and `Other` at the end. */
export function historySeries(
  usage: HistoryUsage,
  view: Pick<HistoryView, 'breakdown'>,
  measure: HistoryMeasure,
  currency: string | null
): HistorySeries[] {
  const shown = splitKeys(usage)
  const series = usage.splitGroups
    .filter(({ key }) => key !== OTHER_USAGE_GROUP && shown.has(key))
    .sort(byMeasure(measure, currency))
    .map((group) => ({
      key: group.key,
      label: groupLabel(group, view.breakdown),
    }))
  return shown.has(OTHER_USAGE_GROUP)
    ? [...series, { key: OTHER_USAGE_GROUP, label: 'Other' }]
    : series
}

/** Whether the answer splits by the largest groups of another measure too. */
export function holdsMeasure(
  usage: HistoryUsage,
  measure: HistoryMeasure,
  currency: string | null
): boolean {
  const shown = splitKeys(usage)
  return usage.splitGroups
    .filter(({ key }) => key !== OTHER_USAGE_GROUP)
    .sort(byMeasure(measure, currency))
    .slice(0, SHOWN_GROUPS)
    .every(({ key }) => shown.has(key))
}

export type HistoryColumn = {
  /** The first day of the column. */
  key: string
  label: string
  /** The first day again, for the axis. */
  tick: string
  /** False when no work was done, which is not the same as an unknown value. */
  used: boolean
  /** In the order of the series; without the ones that did nothing. */
  parts: { key: string; value: number | string | null }[]
  total: number | string | null
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const dayLabel = (date: string) =>
  dayFormat.format(new Date(`${date}T00:00:00Z`))

/** The days of each column: one, or a week from Monday to Sunday. */
function columnDays(view: HistoryView): string[][] {
  const days = daysOf(view)
  if (view.days < WEEKLY_FROM_DAYS) return days.map((day) => [day])
  const weeks = new Map<string, string[]>()
  for (const day of days) {
    const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
    const monday = addDays(day, -weekday)
    weeks.set(monday, [...(weeks.get(monday) ?? []), day])
  }
  return [...weeks.values()]
}

/** Adds values of one measure. Unknown ones are left out, and alone stay unknown. */
function sum(
  values: readonly (number | string | null)[]
): number | string | null {
  const known = values.filter((value) => value !== null)
  if (known.length === 0) return null
  const amounts = known.filter((value) => typeof value === 'string')
  return amounts.length > 0
    ? addAmounts(amounts)
    : known.reduce<number>((total, value) => total + Number(value), 0)
}

export function historyColumns(
  usage: HistoryUsage,
  view: HistoryView,
  series: readonly HistorySeries[],
  measure: HistoryMeasure,
  currency: string | null
): HistoryColumn[] {
  const byDay = new Map(usage.groups.map((group) => [group.key, group]))
  return columnDays(view).map((days) => {
    const groups = days.flatMap((day) => byDay.get(day) ?? [])
    const first = days[0]!
    const last = days.at(-1)!
    return {
      key: first,
      label:
        first === last
          ? dayLabel(first)
          : `${dayLabel(first)} – ${dayLabel(last)}`,
      tick: dayLabel(first),
      used: groups.length > 0,
      parts: series.flatMap(({ key }) => {
        const figures = groups.flatMap(
          ({ split = [] }) =>
            split.find((part) => part.key === key)?.figures ?? []
        )
        return figures.length === 0
          ? []
          : [
              {
                key,
                value: sum(
                  figures.map((part) => measured(part, measure, currency))
                ),
              },
            ]
      }),
      total: sum(groups.map((group) => measured(group, measure, currency))),
    }
  })
}

/** The name of a group. The API names projects and accounts. */
function groupLabel(
  { key, label }: Pick<UsageSummaryGroup, 'key' | 'label'>,
  breakdown: HistoryBreakdown
): string {
  if (label) return label
  if (key === 'unknown') return 'Unknown'
  switch (breakdown) {
    case 'model':
      return key
    case 'harness':
      return resolvePresenceIdentity({ harness: key }).harnessName
    case 'role':
      return words(key)
    // A record that is gone, or that this person may not see.
    case 'project':
      return 'Unknown project'
    case 'account':
      return 'Unknown account'
  }
}

export type HistoryRow = {
  key: string
  label: string
  /** The catalog key of a model, for its mark and name. */
  model?: string
  href?: string
  tokens: number | null
  cachedShare: number | null
  apiValue: string | null
  paid: string | null
  sessions: number
}

/** Every group of the range, the largest of the measure first. */
export function historyRows(
  usage: HistoryUsage,
  view: HistoryView,
  measure: HistoryMeasure,
  currency: string | null
): HistoryRow[] {
  return [...usage.splitGroups]
    .sort(byMeasure(measure, currency))
    .map((group) => {
      const href = reportHref(group, view)
      return {
        key: group.key,
        label: groupLabel(group, view.breakdown),
        ...(view.breakdown === 'model' && group.key !== 'unknown'
          ? { model: group.key }
          : {}),
        ...(href ? { href } : {}),
        tokens: totalTokens(group),
        cachedShare: group.cacheHitRate,
        apiValue: amountsText(group, 'api-value'),
        paid: amountsText(group, 'paid'),
        sessions: group.executions,
      }
    })
}

/** The AI delivery report knows projects and models, and nothing else of these. */
function reportHref(
  { key, label }: UsageSummaryGroup,
  view: HistoryView
): string | null {
  const seconds = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000
  const search = new URLSearchParams({
    from: String(seconds(view.since)),
    to: String(seconds(addDays(view.until, 1))),
  })
  if (view.breakdown === 'project') {
    if (!label) return null
    search.set('projectId', key)
  } else if (view.breakdown === 'model' && key !== 'unknown') {
    if (view.projectId) search.set('projectId', view.projectId)
    search.set('model', key)
  } else return null
  return `/reports/ai-delivery?${search}`
}
