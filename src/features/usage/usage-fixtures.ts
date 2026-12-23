import {
  usedTone,
  type FleetUsageSummary,
  type FleetUsageAccount,
  type FleetUsageLimit,
} from '@876/projects/contracts'
import type { UsageSummaryState } from '@/types/usage'

/** Thursday 2026-12-10 15:00 UTC. */
export const USAGE_NOW = Date.UTC(2026, 11, 10, 15, 0, 0) / 1000

export function usageLimit(
  overrides: Partial<FleetUsageLimit> = {}
): FleetUsageLimit {
  const usedPercent =
    overrides.usedPercent === undefined ? 40 : overrides.usedPercent
  return {
    key: 'acct_claude:subscription:five_hour:-',
    title: 'Current session',
    scopeModel: null,
    usedPercent,
    tone: usedTone(usedPercent),
    resetsAt: USAGE_NOW + 3 * 3600,
    runsOutAt: null,
    readAt: USAGE_NOW - 120,
    status: 'fresh',
    ...overrides,
  }
}

export function usageAccount(
  overrides: Partial<FleetUsageAccount> = {}
): FleetUsageAccount {
  const limits = overrides.limits ?? [usageLimit()]
  const percents = limits
    .filter((limit) => limit.scopeModel === null && limit.usedPercent !== null)
    .map((limit) => limit.usedPercent as number)
  return {
    accountRef: 'acct_claude',
    name: 'claude2',
    providerKey: 'anthropic',
    harnessKey: 'claude',
    productName: 'Claude',
    planName: 'Claude Pro',
    worstPercent: percents.length > 0 ? Math.max(...percents) : null,
    limits,
    unavailable: null,
    unlimited: false,
    ...overrides,
  }
}

function summaryOf(
  accounts: FleetUsageAccount[],
  overrides: Partial<FleetUsageSummary> = {}
): FleetUsageSummary {
  const worst = accounts
    .filter((entry) => entry.worstPercent !== null)
    .sort((a, b) => (b.worstPercent ?? 0) - (a.worstPercent ?? 0))[0]
  const percent = worst?.worstPercent ?? null
  const providerKeys = [...new Set(accounts.map((entry) => entry.providerKey))]
  return {
    ring: {
      percent,
      tone: usedTone(percent),
      providerKey: worst?.providerKey ?? null,
      accountRef: worst?.accountRef ?? null,
      label:
        percent === null
          ? 'Usage: no recent readings'
          : `Usage: ${worst?.productName} limit ${percent}% used`,
      readAt: percent === null ? null : USAGE_NOW - 120,
      old: false,
    },
    headline: 'On track. All accounts should reach their resets.',
    providers: providerKeys.map((providerKey) => {
      const worstPercent = Math.max(
        ...accounts
          .filter((entry) => entry.providerKey === providerKey)
          .map((entry) => entry.worstPercent ?? -1)
      )
      const value = worstPercent < 0 ? null : worstPercent
      return { providerKey, worstPercent: value, tone: usedTone(value) }
    }),
    accounts,
    newestReadingAt: USAGE_NOW - 120,
    ...overrides,
  }
}

/** What `useUsageSummary` returns; a summary makes it ready unless told otherwise. */
export function usageState(
  overrides: Partial<UsageSummaryState> = {}
): UsageSummaryState {
  const summary = overrides.summary ?? null
  return {
    summary,
    phase: summary ? 'ready' : 'loading',
    old: false,
    refreshFailed: false,
    receivedAt: summary ? USAGE_NOW : null,
    offline: false,
    refreshing: false,
    refresh: () => {},
    now: USAGE_NOW,
    timeZone: 'UTC',
    ...overrides,
  }
}

const claude = (percent: number) =>
  usageAccount({
    limits: [
      usageLimit({ usedPercent: percent }),
      usageLimit({
        key: 'acct_claude:subscription:weekly:-',
        title: 'Weekly',
        usedPercent: 12,
        resetsAt: USAGE_NOW + 2 * 86400,
      }),
      usageLimit({
        key: 'acct_claude:subscription:weekly_model:Opus',
        title: 'Opus weekly',
        scopeModel: 'Opus',
        usedPercent: 3,
        resetsAt: USAGE_NOW + 2 * 86400,
      }),
    ],
  })

const codex = (percent: number, runsOutAt: number | null = null) =>
  usageAccount({
    accountRef: 'acct_codex',
    name: 'codex',
    providerKey: 'openai',
    harnessKey: 'codex',
    productName: 'Codex',
    planName: 'ChatGPT Plus',
    limits: [
      usageLimit({
        key: 'acct_codex:subscription:five_hour:-',
        title: '5-hour',
        usedPercent: percent,
        runsOutAt,
      }),
    ],
  })

const signedOut = usageAccount({
  accountRef: 'acct_agy',
  name: 'agy',
  providerKey: 'google',
  harnessKey: 'agy',
  productName: 'Gemini',
  planName: null,
  limits: [],
  unavailable: { reason: 'Signed out' },
})

export const USAGE_FIXTURES = {
  empty: summaryOf([], {
    ring: {
      percent: null,
      tone: 'neutral',
      providerKey: null,
      accountRef: null,
      label: 'Usage: no recent readings',
      readAt: null,
      old: false,
    },
    headline: 'No AI accounts connected.',
    newestReadingAt: null,
  }),
  allFresh: summaryOf([claude(40), codex(20)]),
  claudeOnTrack: summaryOf([claude(85)], {
    headline:
      'On track. Claude should reach its 6:00 PM reset with room to spare.',
  }),
  codexRunningOut: summaryOf([codex(92, USAGE_NOW + 25 * 60), claude(30)], {
    headline:
      'Codex runs out in about 25 min at this pace. Claude is on track.',
  }),
  exhausted: summaryOf([codex(100), claude(30)], {
    headline: 'Codex limit reached. Resets in 3 h.',
  }),
  signedOut: summaryOf([claude(40), signedOut]),
} satisfies Record<string, FleetUsageSummary>
