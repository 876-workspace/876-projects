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
  const limited = accounts.filter((entry) => !entry.unlimited)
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
    counts: {
      read: limited.filter((entry) => entry.unavailable === null).length,
      total: limited.length,
    },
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

const gemini = (name: string, percent: number) =>
  usageAccount({
    accountRef: `acct_${name}`,
    name,
    providerKey: 'google',
    harnessKey: 'agy',
    productName: 'Gemini',
    planName: 'Google AI Pro',
    limits: [
      usageLimit({
        key: `acct_${name}:subscription:five_hour:-`,
        title: '5-hour',
        usedPercent: percent,
      }),
    ],
  })

const gatewayRow = {
  used: null,
  limit: null,
  remaining: null,
  usedPercent: null,
  resetsAt: null,
  observedAt: USAGE_NOW - 120,
  status: 'fresh',
  exhausted: false,
  unknown: false,
} as const

/** A key paid from a balance: nothing to take a percentage of. */
const gateway = usageAccount({
  accountRef: 'acct_gateway',
  name: 'deepseek',
  providerKey: 'vercel',
  harnessKey: null,
  productName: 'Vercel AI Gateway',
  planName: null,
  worstPercent: null,
  limits: [
    usageLimit({
      key: 'acct_gateway:gateway:balance:-',
      title: 'Balance',
      usedPercent: null,
      resetsAt: null,
    }),
  ],
  gateway: {
    title: 'Vercel AI Gateway',
    accountName: 'deepseek',
    label: 'AI Gateway credits',
    state: 'available',
    rows: [
      {
        ...gatewayRow,
        kind: 'balance',
        title: 'Gateway credit balance',
        remaining: 12.5,
      },
      {
        ...gatewayRow,
        kind: 'total',
        title: 'Total reported usage',
        used: 7.5,
      },
    ],
    syncedAt: USAGE_NOW - 120,
  },
})

const openCode = usageAccount({
  accountRef: 'acct_opencode',
  name: 'OpenCode',
  providerKey: 'opencode',
  harnessKey: 'opencode',
  productName: 'OpenCode',
  planName: null,
  limits: [],
  unlimited: true,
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
  /** Eleven accounts, as one organization's machines report them. */
  fleet: summaryOf(
    [
      codex(92, USAGE_NOW + 25 * 60),
      ...[72, 42, 30, 12].map((percent, index) => ({
        ...claude(percent),
        accountRef: `acct_claude${index + 1}`,
        name: `claude${index + 1}`,
      })),
      gemini('gemini1', 55),
      gemini('gemini2', 20),
      gemini('gemini3', 5),
      { ...signedOut, name: 'gemini4' },
      gateway,
      openCode,
    ],
    {
      headline:
        'Codex runs out in about 25 min at this pace. Claude, Gemini and Vercel AI Gateway are on track.',
    }
  ),
} satisfies Record<string, FleetUsageSummary>
