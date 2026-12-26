import type { UsageFigures, UsageSummary } from '@876/projects/contracts'

/** Complete usage of nothing, for tests to fill in. */
export function usageFigures(
  overrides: Partial<UsageFigures> = {}
): UsageFigures {
  return {
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    webSearchRequests: null,
    requests: 1,
    executions: 1,
    completeness: 'complete',
    incompleteReasons: [],
    incompleteExecutions: 0,
    apiValue: null,
    currency: overrides.apiValue ? 'USD' : null,
    unpricedRequests: 0,
    missingRates: [],
    cash: null,
    cashCurrency: overrides.cash ? 'USD' : null,
    cashState: 'unknown',
    unknownFundingRequests: 0,
    restricted: false,
    cacheHitRate: null,
    cacheSavings: null,
    ...overrides,
  }
}

export type UsageGroupFixture = UsageFigures & {
  key: string
  label?: string | null
}

export function usageSummaryOf(
  groupBy: UsageSummary['groupBy'],
  groups: UsageGroupFixture[],
  total: UsageFigures = usageFigures(groups[0])
): UsageSummary {
  return {
    since: '2026-12-01',
    until: '2026-12-07',
    groupBy,
    total,
    groups: groups.map((group) => ({ label: null, ...group })),
    rest: null,
    limits: [],
  }
}
