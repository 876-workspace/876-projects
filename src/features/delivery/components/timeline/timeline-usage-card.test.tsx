// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NO_AMOUNTS } from '@/features/usage/usage-amounts'
import {
  usageFigures,
  usageSummaryOf,
} from '@/features/usage/usage-figures-fixtures'
import { TimelineUsageCard } from './timeline-usage-card.js'
import { buildUsageBreakdown, type UsageBreakdown } from './timeline-model.js'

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
    ...NO_AMOUNTS,
    apiValue: '0.98',
    currency: 'USD',
    cacheHitRate: 0.8,
    cacheSavings: '1.52',
    hasUsage: true,
    latencyMs: null,
    modelGroups: [],
    ...overrides,
  }
}

describe('TimelineUsageCard', () => {
  it('explains the API-price value and shows the cache figures', async () => {
    render(<TimelineUsageCard usage={baseUsage()} />)

    const trigger = screen.getByRole('button', { name: 'API-price value' })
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
    expect(screen.queryByText(/not included/)).toBeNull()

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
          cacheSavings: '-0.25',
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

  it('shows an unknown value as Unknown, never as $0.00', () => {
    render(
      <TimelineUsageCard
        usage={baseUsage({
          apiValue: null,
          currency: null,
          unpricedRequests: 2,
          cacheHitRate: null,
          cacheSavings: null,
        })}
      />
    )

    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.queryByText('$0.00')).toBeNull()
    expect(
      screen.getByText('2 requests have no price and are not included.')
    ).toBeTruthy()
    expect(screen.queryByText(/Cache hit:/)).toBeNull()
    expect(screen.queryByText(/Cache savings:/)).toBeNull()
  })

  it('takes the amounts of the server’s total, and shows a payment beside the value', () => {
    const figures = usageFigures({ inputTokens: 1_000_000 })
    const usage = buildUsageBreakdown({
      selectedLane: null,
      usageSummary: usageSummaryOf(
        'model',
        [
          { key: 'claude-sonnet-5-5', ...figures, apiValue: '0.98' },
          { key: 'mystery-model', ...figures },
        ],
        usageFigures({
          inputTokens: 2_000_000,
          apiValue: '0.98',
          unpricedRequests: 3,
          cash: '0.4',
          cashState: 'billed',
        })
      ),
    })
    render(<TimelineUsageCard usage={usage} />)

    expect(screen.getByText('$0.98')).toBeTruthy()
    expect(screen.getByText('Paid')).toBeTruthy()
    expect(screen.getByText('$0.40')).toBeTruthy()
    expect(
      screen.getByText('3 requests have no price and are not included.')
    ).toBeTruthy()
  })
})
