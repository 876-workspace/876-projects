/** The view of the usage history that a URL opens, and the URL of a view. */
import type { UsageRankBy, UsageSplitBy } from '@876/projects/contracts'

export const HISTORY_PATH = '/fleet/usage/history'

export const HISTORY_RANGES = [
  { value: '7d', label: '7 days', days: 7 },
  { value: '30d', label: '30 days', days: 30 },
  { value: '90d', label: '90 days', days: 90 },
  { value: 'month', label: 'This month' },
] as const
type NamedRange = (typeof HISTORY_RANGES)[number]['value']

export const HISTORY_MEASURES = [
  { value: 'tokens', label: 'Tokens' },
  { value: 'api-value', label: 'API-price value' },
  { value: 'paid', label: 'Paid' },
] as const
export type HistoryMeasure = (typeof HISTORY_MEASURES)[number]['value']

/** People are not among them: this page is no leaderboard. */
export const HISTORY_BREAKDOWNS = [
  { value: 'project', label: 'Project' },
  { value: 'model', label: 'Model' },
  { value: 'role', label: 'Role' },
  { value: 'harness', label: 'Coding tool' },
  { value: 'account', label: 'Account' },
] as const satisfies readonly { value: UsageSplitBy; label: string }[]
export type HistoryBreakdown = (typeof HISTORY_BREAKDOWNS)[number]['value']

export const HISTORY_MAX_DAYS = 366

/** Dates are UTC days, both included. */
export type DayRange = { since: string; until: string }

export type HistoryView = DayRange & {
  range: NamedRange | 'custom'
  days: number
  /** The range of the same length right before this one. */
  previous: DayRange
  measure: HistoryMeasure
  breakdown: HistoryBreakdown
  projectId: string | null
  currency: string | null
  /** The last day of the range is not over yet. */
  endsToday: boolean
}

const DAY_MS = 86_400_000

/** Null for anything but a real date. */
function dayNumber(date: string | undefined): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const time = Date.parse(`${date}T00:00:00Z`)
  return Number.isNaN(time) || dateOf(time / DAY_MS) !== date
    ? null
    : time / DAY_MS
}
const dateOf = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10)

export function addDays(date: string, days: number): string {
  return dateOf(Date.parse(`${date}T00:00:00Z`) / DAY_MS + days)
}

export function daysOf({ since, until }: DayRange): string[] {
  const days: string[] = []
  for (let day = since; day <= until; day = addDays(day, 1)) days.push(day)
  return days
}

const oneOf = <Value extends string>(
  options: readonly { value: Value }[],
  value: string | undefined
) => options.find((option) => option.value === value)?.value

export type HistoryParams = Partial<
  Record<
    'range' | 'since' | 'until' | 'measure' | 'by' | 'projectId' | 'currency',
    string | string[]
  >
>

/** Reads a URL. What is missing or makes no sense becomes the default. */
export function historyView(params: HistoryParams, now: Date): HistoryView {
  const text = (key: keyof HistoryParams) => {
    const value = params[key]
    return (Array.isArray(value) ? value[0] : value) || undefined
  }
  const today = Math.floor(now.getTime() / DAY_MS)
  const from = dayNumber(text('since'))
  const to = dayNumber(text('until'))
  let range: HistoryView['range'] =
    oneOf(HISTORY_RANGES, text('range')) ?? '30d'
  let since: number
  let until = today
  if (from !== null && to !== null && from <= to && from <= today) {
    range = 'custom'
    // The days to come have no usage, and would only make the range longer.
    until = Math.min(to, today)
    since = Math.max(from, until - HISTORY_MAX_DAYS + 1)
  } else if (range === 'month') {
    since = today - now.getUTCDate() + 1
  } else {
    const days = HISTORY_RANGES.find(({ value }) => value === range)
    since = today - (days && 'days' in days ? days.days : 30) + 1
  }
  const days = until - since + 1
  return {
    range,
    since: dateOf(since),
    until: dateOf(until),
    days,
    previous: { since: dateOf(since - days), until: dateOf(since - 1) },
    measure: oneOf(HISTORY_MEASURES, text('measure')) ?? 'api-value',
    breakdown: oneOf(HISTORY_BREAKDOWNS, text('by')) ?? 'project',
    projectId: text('projectId') ?? null,
    currency: text('currency') ?? null,
    endsToday: until === today,
  }
}

/** Only what differs from the default view is in the URL. */
export function historyHref(
  view: Partial<
    Pick<
      HistoryView,
      | 'range'
      | 'since'
      | 'until'
      | 'measure'
      | 'breakdown'
      | 'projectId'
      | 'currency'
    >
  >
): string {
  const search = new URLSearchParams()
  if (view.range === 'custom' && view.since && view.until) {
    search.set('since', view.since)
    search.set('until', view.until)
  } else if (view.range && view.range !== '30d') search.set('range', view.range)
  if (view.measure && view.measure !== 'api-value')
    search.set('measure', view.measure)
  if (view.breakdown && view.breakdown !== 'project')
    search.set('by', view.breakdown)
  if (view.projectId) search.set('projectId', view.projectId)
  if (view.currency) search.set('currency', view.currency)
  const query = search.toString()
  return query ? `${HISTORY_PATH}?${query}` : HISTORY_PATH
}

export const RANK_BY: Record<HistoryMeasure, UsageRankBy> = {
  tokens: 'tokens',
  'api-value': 'api-value',
  paid: 'cash',
}
