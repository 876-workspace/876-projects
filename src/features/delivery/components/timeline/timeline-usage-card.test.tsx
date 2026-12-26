// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { usageSummarySchema } from '@876/projects/contracts'
import { TimelineUsageCard } from './timeline-usage-card.js'
import {
  buildUsageBreakdown,
  summarizeUsageTotals,
  type UsageBreakdown,
} from './timeline-model.js'

afterEach(() => {
  cleanup()
})

function baseUsage(overrides: Partial<UsageBreakdown> = {}): UsageBreakdown {
  return {
    scope: 'run',
    scopeLabel: 'Run usage',
    modelName: 'Claude Sonnet 5.5',
    modelIconKey: undefined,
    harnessName: 'Claude Code',
    reasoningEffort: 'high',
    routeName: 'native',
    statusLabel: 'completed',
    inputTokens: 1_000_000,
    cachedInputTokens: 800_000,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0,
    outputTokens: 50_000,
    reasoningTokens: 0,
    totalTokens: 1_050_000,
    costUsd: 0.98,
    currency: 'USD',
    costBasis: 'api-equivalent',
    unpricedObservations: 0,
    cacheHitRate: 0.8,
    cacheSavings: 1.52,
    hasUsage: true,
    latencyMs: null,
    modelGroups: [],
    ...overrides,
  }
}

describe('TimelineUsageCard', () => {
  it('shows API-equivalent label with tooltip, cost, and cache figures', async () => {
    render(<TimelineUsageCard usage={baseUsage()} />)

    const trigger = screen.getByRole('button', { name: 'API-equivalent' })
    expect(trigger).toBeTruthy()
    expect(screen.queryByText(/Claude Code/)).toBeNull()
    expect(screen.getByRole('img', { name: 'Claude Code' })).toHaveAttribute(
      'title',
      'Claude Code'
    )
    expect(screen.getByText('high reasoning')).toBeTruthy()
    expect(screen.getByText('$0.98')).toBeTruthy()
    expect(screen.getByText(/Cache hit:/)).toBeTruthy()
    expect(screen.getByText('80%')).toBeTruthy()
    expect(screen.getByText(/Cache savings:/)).toBeTruthy()
    expect(screen.getByText('$1.52')).toBeTruthy()
    expect(screen.queryByText(/excludes/i)).toBeNull()

    fireEvent.focus(trigger)
    expect(
      await screen.findByText(
        "List price on the developer's API for these tokens. Not your subscription bill."
      )
    ).toBeTruthy()
  })

  it('splits output into visible output and reasoning, and names a cache loss as a cost', () => {
    render(
      <TimelineUsageCard
        usage={baseUsage({
          inputTokens: 13_100,
          cachedInputTokens: 10_000,
          cacheWrite5mTokens: 3_000,
          cacheWrite1hTokens: 0,
          outputTokens: 500,
          reasoningTokens: 100,
          cacheSavings: -0.25,
        })}
      />
    )

    const rows = screen
      .getAllByRole('row')
      .map((row) => row.textContent)
      .slice(1)
    expect(rows).toEqual([
      'Input1001%',
      'Cached1000074%',
      'Cache write300022%',
      'Output4003%',
      'Reasoning1001%',
    ])
    expect(screen.getByText(/Cache cost:/)).toBeTruthy()
    expect(screen.getByText('$0.25')).toBeTruthy()
  })

  it('shows Unknown and never $0.00 when cost basis is unknown', () => {
    render(
      <TimelineUsageCard
        usage={baseUsage({
          costUsd: 0,
          costBasis: 'unknown',
          unpricedObservations: 2,
          cacheHitRate: null,
          cacheSavings: null,
        })}
      />
    )

    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.queryByText('$0.00')).toBeNull()
    expect(screen.getByText('excludes 2 unpriced')).toBeTruthy()
    expect(screen.queryByText(/Cache hit:/)).toBeNull()
    expect(screen.queryByText(/Cache savings:/)).toBeNull()
  })

  it('shows partial priced sum with excludes N unpriced', () => {
    const summary = usageSummarySchema.parse({
      since: '2026-12-01',
      until: '2026-12-01',
      groupBy: 'model',
      groups: [
        {
          key: 'claude-sonnet-5-5',
          inputTokens: 1_000_000,
          cachedInputTokens: 800_000,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          outputTokens: 50_000,
          reasoningTokens: 0,
          completeness: 'complete',
          incompleteReasons: [],
          incompleteExecutions: 0,
          cost: 0.98,
          costBasis: 'api-equivalent',
          currency: 'USD',
          unpricedObservations: 0,
          cacheHitRate: 0.8,
          cacheSavings: 1.52,
        },
        {
          key: 'mystery-model',
          inputTokens: 50_000,
          cachedInputTokens: 0,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          outputTokens: 10_000,
          reasoningTokens: 0,
          completeness: 'complete',
          incompleteReasons: [],
          incompleteExecutions: 0,
          cost: null,
          costBasis: 'unknown',
          currency: null,
          unpricedObservations: 3,
          cacheHitRate: 0,
          cacheSavings: null,
        },
      ],
      limits: [],
    })

    const totals = summarizeUsageTotals(summary)
    expect(totals.totalCostUsd).toBe(0.98)
    expect(totals.costBasis).toBe('api-equivalent')
    expect(totals.unpricedObservations).toBe(3)
    expect(totals.cacheSavings).toBe(1.52)

    const breakdown = buildUsageBreakdown({
      selectedLane: null,
      usageSummary: summary,
    })
    render(<TimelineUsageCard usage={breakdown} />)

    expect(screen.getByText('API-equivalent')).toBeTruthy()
    expect(screen.getByText('$0.98')).toBeTruthy()
    expect(screen.getByText('excludes 3 unpriced')).toBeTruthy()
  })

  it('renders Reported and Mixed labels without the API-equivalent tooltip', () => {
    const { rerender } = render(
      <TimelineUsageCard
        usage={baseUsage({ costBasis: 'reported', costUsd: 1.25 })}
      />
    )
    expect(screen.getByText('Reported')).toBeTruthy()
    expect(screen.getByText('$1.25')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'API-equivalent' })).toBeNull()

    rerender(
      <TimelineUsageCard
        usage={baseUsage({ costBasis: 'mixed', costUsd: 2.5 })}
      />
    )
    expect(screen.getByText('Mixed')).toBeTruthy()
    expect(screen.getByText('$2.50')).toBeTruthy()
  })
})
