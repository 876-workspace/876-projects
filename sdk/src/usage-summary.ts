import {
  AI_HARNESSES,
  AI_PROVIDERS,
  resolveHarnessKey,
} from './shared/ai-branding/identity.js'
import {
  fleetAccountReadiness,
  forecastExhaustAt,
  usageLimitStatus,
} from './fleet-readiness.js'
import { formatWhen } from './fleet-time.js'
import { gatewayUsageCard, type GatewayUsageCard } from './gateway-usage.js'
import type { FleetAccount } from './machines.js'
import { usageWindowStatus, type UsageLimitReading } from './usage-ledger.js'

export type UsageTone = 'neutral' | 'warning' | 'negative'

/** Neutral below 70% used, amber from 70 to 90, red above 90. */
export function usedTone(usedPercent: number | null): UsageTone {
  if (usedPercent === null || usedPercent < 70) return 'neutral'
  if (usedPercent <= 90) return 'warning'
  return 'negative'
}

export type FleetUsageLimit = {
  key: string
  /** `Current session` for Anthropic five-hour, else `5-hour`, `Weekly`, `Daily`, or the model name and window. */
  title: string
  scopeModel: string | null
  /** Share used, 0-100; an exhausted limit is 100. */
  usedPercent: number | null
  tone: UsageTone
  resetsAt: number | null
  /** When the limit runs out at its current pace; only set when before the reset. */
  runsOutAt: number | null
  status: 'fresh' | 'stale' | 'unreadable'
}

export type FleetUsageAccount = {
  accountRef: string
  /** `displayName ?? label`. */
  name: string
  providerKey: string
  harnessKey: string | null
  /** The product people know the account by, e.g. `Claude`, `Codex`, `Gemini`. */
  productName: string
  planName: string | null
  worstPercent: number | null
  /** Account-wide limits first (5-hour, then weekly, then others), then model-scoped by title. */
  limits: FleetUsageLimit[]
  unavailable: { reason: string } | null
  /** True for a tool that has no usage limits, such as OpenCode with free models. */
  unlimited: boolean
  /** The Vercel AI Gateway card, for accounts read from the gateway; its rows are also in `limits`. */
  gateway?: GatewayUsageCard | null
}

export type FleetUsageSummary = {
  ring: {
    percent: number | null
    tone: UsageTone
    providerKey: string | null
    accountRef: string | null
    label: string
  }
  headline: string
  providers: {
    providerKey: string
    worstPercent: number | null
    tone: UsageTone
  }[]
  /** Readable accounts by worst limit, then unavailable accounts, then tools without limits. */
  accounts: FleetUsageAccount[]
  newestReadingAt: number | null
}

const HARNESS_PRODUCT: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  agy: 'Gemini',
}

function productName(providerKey: string, harnessKey: string | null): string {
  if (harnessKey && HARNESS_PRODUCT[harnessKey])
    return HARNESS_PRODUCT[harnessKey]
  return (
    AI_PROVIDERS.find((entry) => entry.key === providerKey)?.name ?? providerKey
  )
}

const WINDOW_LABEL: Record<string, string> = {
  five_hour: '5-hour',
  daily: 'Daily',
  weekly: 'Weekly',
  weekly_model: 'Weekly',
  monthly: 'Monthly',
  credits: 'Credits',
  balance: 'Balance',
}

function windowLabel(windowKind: string): string {
  const known = WINDOW_LABEL[windowKind]
  if (known) return known
  const spaced = windowKind.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function limitTitle(providerKey: string, reading: UsageLimitReading): string {
  if (reading.scopeModel)
    return `${reading.scopeModel} ${windowLabel(reading.windowKind).toLowerCase()}`
  if (reading.windowKind === 'five_hour' && providerKey === 'anthropic')
    return 'Current session'
  return windowLabel(reading.windowKind)
}

function windowRank(windowKind: string): number {
  if (windowKind === 'five_hour') return 0
  if (windowKind === 'weekly') return 1
  return 2
}

function historyOf(account: FleetAccount, reading: UsageLimitReading) {
  return (
    account.history?.find(
      (entry) =>
        entry.harnessKey === reading.harnessKey &&
        entry.bucket === reading.bucket &&
        entry.windowKind === reading.windowKind &&
        entry.scopeModel === reading.scopeModel
    )?.points ?? []
  )
}

type Candidate = {
  account: FleetUsageAccount
  limit: FleetUsageLimit
  exhausted: boolean
}

function summarizeLimit(
  account: FleetAccount,
  reading: UsageLimitReading,
  now: number
): { limit: FleetUsageLimit; exhausted: boolean } {
  const window = usageWindowStatus(reading, now)
  const view = usageLimitStatus(reading, now)
  const exhausted = view.status === 'limit-reached'
  // After a reset passes, the old percent no longer describes the limit.
  const reset = view.status === 'probably-reset'
  const status = reset && window.status === 'fresh' ? 'stale' : window.status
  const usedPercent = reset
    ? null
    : exhausted || reading.state === 'exhausted'
      ? 100
      : reading.usedPercent === null
        ? null
        : Math.min(100, Math.max(0, Math.round(reading.usedPercent)))
  const forecast =
    status === 'fresh'
      ? forecastExhaustAt(reading, historyOf(account, reading), now)
      : null
  return {
    exhausted: exhausted && status === 'fresh',
    limit: {
      key: `${account.accountRef}:${reading.bucket}:${reading.windowKind}:${reading.scopeModel ?? '-'}`,
      title: limitTitle(account.providerKey, reading),
      scopeModel: reading.scopeModel,
      usedPercent,
      tone: usedTone(usedPercent),
      resetsAt: reading.resetsAt,
      runsOutAt: forecast,
      status,
    },
  }
}

const UNAVAILABLE_REASON: Record<string, string> = {
  paused: 'Paused',
  'signed-out': 'Signed out',
  'not-read': 'Not read lately',
  'no-reading': 'No reading yet',
}

function summarizeAccount(
  account: FleetAccount,
  now: number
): { summary: FleetUsageAccount; exhausted: Set<string> } {
  const readiness = account.readiness ?? fleetAccountReadiness(account, [], now)
  const unavailableReason = UNAVAILABLE_REASON[readiness.state] ?? null
  const harnessKey = account.installs?.[0]?.harnessKey ?? null
  const exhausted = new Set<string>()
  const ranked = account.windows
    .filter((reading) => !reading.cleared)
    .map((reading) => {
      const built = summarizeLimit(account, reading, now)
      if (built.exhausted) exhausted.add(built.limit.key)
      return { reading, limit: built.limit }
    })
    .sort((a, b) => {
      const wide =
        Number(a.limit.scopeModel !== null) -
        Number(b.limit.scopeModel !== null)
      if (wide !== 0) return wide
      if (a.limit.scopeModel === null) {
        const rank =
          windowRank(a.reading.windowKind) - windowRank(b.reading.windowKind)
        if (rank !== 0) return rank
      }
      return a.limit.title.localeCompare(b.limit.title)
    })
  const limits = ranked.map((entry) => entry.limit)
  const gateway = gatewayUsageCard(account, now)
  const percents = limits
    .filter(
      (limit) =>
        limit.scopeModel === null &&
        limit.status === 'fresh' &&
        limit.usedPercent !== null
    )
    .map((limit) => limit.usedPercent as number)
  return {
    exhausted,
    summary: {
      accountRef: account.accountRef,
      name: account.displayName ?? account.label,
      providerKey: account.providerKey,
      harnessKey,
      productName: productName(account.providerKey, harnessKey),
      planName: account.plan?.name ?? account.planLabel ?? null,
      worstPercent:
        unavailableReason === null && percents.length > 0
          ? Math.max(...percents)
          : null,
      limits,
      unavailable: unavailableReason ? { reason: unavailableReason } : null,
      unlimited: false,
      ...(gateway ? { gateway } : {}),
    },
  }
}

/** An installed tool that was never read has nothing to limit, so it is shown as a tool. */
function isUnlimitedTool(account: FleetAccount): boolean {
  return (
    account.kind === 'install' &&
    !account.windows.some((reading) => !reading.cleared)
  )
}

/** One entry per tool without limits, however many machines have it installed. */
function summarizeUnlimitedTools(
  accounts: readonly FleetAccount[]
): FleetUsageAccount[] {
  const byHarness = new Map<string, FleetUsageAccount>()
  const ordered = accounts
    .filter(isUnlimitedTool)
    .sort((a, b) => a.accountRef.localeCompare(b.accountRef))
  for (const account of ordered) {
    const harnessKey = account.installs?.[0]?.harnessKey ?? account.providerKey
    if (byHarness.has(harnessKey)) continue
    const brandKey = resolveHarnessKey(harnessKey)
    const name =
      AI_HARNESSES.find((entry) => entry.key === brandKey)?.name ??
      account.label
    byHarness.set(harnessKey, {
      accountRef: account.accountRef,
      name,
      providerKey: account.providerKey,
      harnessKey,
      productName: name,
      planName: null,
      worstPercent: null,
      limits: [],
      unavailable: null,
      unlimited: true,
    })
  }
  return [...byHarness.values()].sort((a, b) => a.name.localeCompare(b.name))
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** `25 min`, `3 h`, `2 days`: a compact span for headlines. */
function shortSpan(seconds: number): string {
  const value = Math.max(0, seconds)
  if (value < 3600) return `${Math.max(1, Math.round(value / 60))} min`
  if (value < 86400) return `${Math.round(value / 3600)} h`
  const days = Math.round(value / 86400)
  return `${days} day${days === 1 ? '' : 's'}`
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/**
 * One compact summary of every fleet account's limits: the ring (the single
 * most-used fresh account-wide limit), a one-sentence headline, provider
 * totals and each account with its limits.
 */
export function summarizeUsage(
  accounts: readonly FleetAccount[],
  now: number,
  timeZone?: string
): FleetUsageSummary {
  const built = accounts
    .filter((account) => !isUnlimitedTool(account))
    .map((account) => summarizeAccount(account, now))
  const all = built.map((entry) => entry.summary)
  const readable = all
    .filter((entry) => entry.unavailable === null)
    .sort(
      (a, b) =>
        (b.worstPercent ?? -1) - (a.worstPercent ?? -1) ||
        a.name.localeCompare(b.name)
    )
  const unavailable = all
    .filter((entry) => entry.unavailable !== null)
    .sort((a, b) => a.name.localeCompare(b.name))

  const exhaustedKeys = new Set(built.flatMap((entry) => [...entry.exhausted]))
  const candidates: Candidate[] = readable.flatMap((account) =>
    account.limits
      .filter(
        (limit) =>
          limit.scopeModel === null &&
          limit.status === 'fresh' &&
          limit.usedPercent !== null
      )
      .map((limit) => ({
        account,
        limit,
        exhausted: exhaustedKeys.has(limit.key),
      }))
  )
  const worst = candidates.reduce<Candidate | null>(
    (best, entry) =>
      best === null ||
      (entry.limit.usedPercent as number) > (best.limit.usedPercent as number)
        ? entry
        : best,
    null
  )

  const providers = [...new Set(readable.map((entry) => entry.providerKey))]
    .map((providerKey) => {
      const percents = readable
        .filter((entry) => entry.providerKey === providerKey)
        .map((entry) => entry.worstPercent)
        .filter((value): value is number => value !== null)
      const worstPercent = percents.length > 0 ? Math.max(...percents) : null
      return { providerKey, worstPercent, tone: usedTone(worstPercent) }
    })
    .sort((a, b) => (b.worstPercent ?? -1) - (a.worstPercent ?? -1))

  const newest = accounts
    .flatMap((account) => account.windows.filter((row) => !row.cleared))
    .map((row) => row.observedAt)
  const newestReadingAt = newest.length > 0 ? Math.max(...newest) : null
  const orderedAccounts = [
    ...readable,
    ...unavailable,
    ...summarizeUnlimitedTools(accounts),
  ]

  if (!worst) {
    const none = accounts.length === 0
    return {
      ring: {
        percent: null,
        tone: 'neutral',
        providerKey: null,
        accountRef: null,
        label: 'Usage: no recent readings',
      },
      headline: none
        ? 'No AI accounts connected.'
        : 'No recent usage readings.',
      providers,
      accounts: orderedAccounts,
      newestReadingAt,
    }
  }

  const percent = worst.limit.usedPercent as number
  const tone = worst.exhausted ? 'negative' : usedTone(percent)
  const name = worst.account.productName
  const ring = {
    percent,
    tone,
    providerKey: worst.account.providerKey,
    accountRef: worst.account.accountRef,
    label: `Usage: ${name} ${lowerFirst(worst.limit.title)} limit ${percent}% used`,
  }

  const forecast = candidates
    .filter((entry) => entry.limit.runsOutAt !== null)
    .sort(
      (a, b) => (a.limit.runsOutAt as number) - (b.limit.runsOutAt as number)
    )[0]
  const productsFresh = [
    ...new Set(candidates.map((entry) => entry.account.productName)),
  ]
  let headline: string
  if (worst.exhausted) {
    const resets = worst.limit.resetsAt
    headline =
      resets !== null && resets > now
        ? `${name} limit reached. Resets in ${shortSpan(resets - now)}.`
        : `${name} limit reached.`
  } else if (forecast) {
    const others = productsFresh.filter(
      (product) => product !== forecast.account.productName
    )
    headline = `${forecast.account.productName} runs out in about ${shortSpan((forecast.limit.runsOutAt as number) - now)} at this pace.`
    if (others.length > 0)
      headline += ` ${joinNames(others)} ${others.length === 1 ? 'is' : 'are'} on track.`
  } else if (tone === 'neutral') {
    headline = 'On track. All accounts should reach their resets.'
  } else if (worst.limit.resetsAt !== null && worst.limit.resetsAt > now) {
    const resets = worst.limit.resetsAt
    const when = formatWhen(resets, now, timeZone)
    headline = when.startsWith('in ')
      ? `On track. ${name} should reach its reset ${when} with room to spare.`
      : `On track. ${name} should reach its ${when} reset with room to spare.`
  } else {
    headline = `On track. ${name} has room to spare.`
  }
  return {
    ring,
    headline,
    providers,
    accounts: orderedAccounts,
    newestReadingAt,
  }
}
