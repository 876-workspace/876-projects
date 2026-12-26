import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UsageSummary, UsageSummaryQuery } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  requireProjectsContext: vi.fn(),
}))

vi.mock('@/ai/catalog/model-name', () => ({
  ModelName: ({
    modelKey,
    name,
    effort,
    showEffort,
  }: {
    modelKey: string | null
    name?: string | null
    effort?: string | null
    showEffort?: boolean
  }) => (
    <span data-testid="model-name" data-model-key={modelKey ?? ''}>
      {name ?? modelKey ?? 'Unknown model'}
      {showEffort && effort ? ` · ${effort}` : ''}
    </span>
  ),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.requireProjectsContext,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      usage: {
        summary: mocks.summary,
      },
    },
  },
}))

const { AiUsageSummary } = await import('./ai-usage-summary.js')

function makeSummary(
  groupBy: UsageSummary['groupBy'],
  groups: UsageSummary['groups']
): { data: UsageSummary; error: null } {
  return {
    data: {
      since: '2026-01-01',
      until: '2026-12-06',
      groupBy,
      groups,
      limits: [],
    },
    error: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireProjectsContext.mockResolvedValue({ orgId: 'org_ctx' })
})

describe('AiUsageSummary', () => {
  it('hides completely when there are no executions', async () => {
    mocks.summary.mockImplementation(
      async (_orgId: string, query: UsageSummaryQuery) =>
        makeSummary(query.groupBy ?? 'model', [])
    )

    const { container } = render(
      await AiUsageSummary({
        orgId: 'org_1',
        scope: { issueId: 'iss_1' },
        since: '2026-01-01',
        until: '2026-12-06',
      })
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('hides when delivery is disabled', async () => {
    mocks.summary.mockResolvedValue({
      data: null,
      error: { code: 'projects/delivery-disabled', message: 'Disabled' },
    })

    const { container } = render(
      await AiUsageSummary({
        orgId: 'org_1',
        scope: { goalId: 'goal_1' },
      })
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('renders executions, tokens, partial pricing with unpriced note, cache hit rate, models with effort and token share, and delegated work note', async () => {
    mocks.summary.mockImplementation(
      async (_orgId: string, query: UsageSummaryQuery) => {
        if (query.groupBy === 'execution') {
          return makeSummary('execution', [
            {
              key: 'agex_1',
              inputTokens: 80_000,
              cachedInputTokens: 40_000,
              cacheWrite5mTokens: 0,
              cacheWrite1hTokens: 0,
              outputTokens: 10_000,
              reasoningTokens: 0,
              completeness: 'complete',
              incompleteReasons: [],
              incompleteExecutions: 0,
              cost: 1.0,
              costBasis: 'api-equivalent',
              currency: 'USD',
              unpricedObservations: 0,
              cacheHitRate: 0.5,
              cacheSavings: 0.2,
            },
            {
              key: 'agex_2',
              inputTokens: 20_000,
              cachedInputTokens: 10_000,
              cacheWrite5mTokens: 0,
              cacheWrite1hTokens: 0,
              outputTokens: 10_000,
              reasoningTokens: 0,
              completeness: 'complete',
              incompleteReasons: [],
              incompleteExecutions: 0,
              cost: 0.5,
              costBasis: 'api-equivalent',
              currency: 'USD',
              unpricedObservations: 2,
              cacheHitRate: 0.5,
              cacheSavings: 0.05,
            },
            {
              key: 'agex_3',
              inputTokens: 0,
              cachedInputTokens: 0,
              cacheWrite5mTokens: 0,
              cacheWrite1hTokens: 0,
              outputTokens: 0,
              reasoningTokens: 0,
              completeness: 'complete',
              incompleteReasons: [],
              incompleteExecutions: 0,
              cost: null,
              costBasis: 'unknown',
              currency: null,
              unpricedObservations: 1,
              cacheHitRate: null,
              cacheSavings: null,
            },
          ])
        }
        if (query.groupBy === 'reasoning') {
          return makeSummary('reasoning', [
            {
              key: 'high',
              inputTokens: 100_000,
              cachedInputTokens: 50_000,
              cacheWrite5mTokens: 0,
              cacheWrite1hTokens: 0,
              outputTokens: 20_000,
              reasoningTokens: 0,
              completeness: 'complete',
              incompleteReasons: [],
              incompleteExecutions: 0,
              cost: 1.5,
              costBasis: 'api-equivalent',
              currency: 'USD',
              unpricedObservations: 2,
              cacheHitRate: 0.5,
              cacheSavings: 0.25,
            },
          ])
        }
        return makeSummary('model', [
          {
            key: 'claude-sonnet-5-5',
            inputTokens: 80_000,
            cachedInputTokens: 40_000,
            cacheWrite5mTokens: 0,
            cacheWrite1hTokens: 0,
            outputTokens: 10_000,
            reasoningTokens: 0,
            completeness: 'complete',
            incompleteReasons: [],
            incompleteExecutions: 0,
            cost: 1.0,
            costBasis: 'api-equivalent',
            currency: 'USD',
            unpricedObservations: 0,
            cacheHitRate: 0.5,
            cacheSavings: 0.2,
          },
          {
            key: 'gpt-6-2-sol',
            inputTokens: 20_000,
            cachedInputTokens: 10_000,
            cacheWrite5mTokens: 0,
            cacheWrite1hTokens: 0,
            outputTokens: 10_000,
            reasoningTokens: 0,
            completeness: 'complete',
            incompleteReasons: [],
            incompleteExecutions: 0,
            cost: 0.5,
            costBasis: 'api-equivalent',
            currency: 'USD',
            unpricedObservations: 2,
            cacheHitRate: 0.5,
            cacheSavings: 0.05,
          },
        ])
      }
    )

    render(
      await AiUsageSummary({
        orgId: 'org_1',
        scope: { issueId: 'iss_1' },
        since: '2026-01-01',
        until: '2026-12-06',
        variant: 'panel',
      })
    )

    expect(mocks.summary).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ issueId: 'iss_1', groupBy: 'model' })
    )
    expect(screen.getByText('AI usage')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('$1.50')).toBeInTheDocument()
    expect(screen.getByText('API-equivalent')).toBeInTheDocument()
    expect(screen.getByText('excludes 2 unpriced')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(
      screen.getByText('claude-sonnet-5-5 · high')
    ).toBeInTheDocument()
    expect(screen.getByText('gpt-6-2-sol · high')).toBeInTheDocument()
    expect(screen.getByText('Includes delegated work')).toBeInTheDocument()
  })

  it('shows Unknown and never $0 when cost is unknown, and supports goalId scope', async () => {
    mocks.summary.mockImplementation(
      async (_orgId: string, query: UsageSummaryQuery) => {
        if (query.groupBy === 'reasoning') return makeSummary('reasoning', [])
        return makeSummary(query.groupBy ?? 'model', [
          {
            key: 'custom-local-model',
            inputTokens: 10_000,
            cachedInputTokens: 0,
            cacheWrite5mTokens: 0,
            cacheWrite1hTokens: 0,
            outputTokens: 2_000,
            reasoningTokens: 0,
            completeness: 'complete',
            incompleteReasons: [],
            incompleteExecutions: 0,
            cost: null,
            costBasis: 'unknown',
            currency: null,
            unpricedObservations: 1,
            cacheHitRate: 0,
            cacheSavings: null,
          },
        ])
      }
    )

    render(
      await AiUsageSummary({
        scope: { goalId: 'goal_42' },
        since: '2026-01-01',
        until: '2026-12-06',
      })
    )

    expect(mocks.summary).toHaveBeenCalledWith(
      'org_ctx',
      expect.objectContaining({ goalId: 'goal_42', groupBy: 'model' })
    )
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument()
    expect(screen.getByText('excludes 1 unpriced')).toBeInTheDocument()
    expect(screen.getByText('Includes delegated work')).toBeInTheDocument()
  })
})
