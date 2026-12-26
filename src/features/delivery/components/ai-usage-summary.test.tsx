import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UsageSummary, UsageSummaryQuery } from '@876/projects/contracts'
import {
  usageFigures,
  usageSummaryOf,
  type UsageGroupFixture,
} from '@/features/usage/usage-figures-fixtures'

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

const answer = (summary: UsageSummary) => ({ data: summary, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireProjectsContext.mockResolvedValue({ orgId: 'org_ctx' })
})

describe('AiUsageSummary', () => {
  it('hides completely when there are no executions', async () => {
    mocks.summary.mockImplementation(
      async (_orgId: string, query: UsageSummaryQuery) =>
        answer(usageSummaryOf(query.groupBy ?? 'model', []))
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

  it('shows the total of the server, what it leaves out, and the models with their effort and share', async () => {
    const total = usageFigures({
      inputTokens: 100_000,
      cachedInputTokens: 50_000,
      outputTokens: 20_000,
      executions: 3,
      apiValue: '1.5',
      unpricedRequests: 2,
      cash: '0.25',
      cashState: 'estimated',
      cacheHitRate: 0.5,
    })
    const groups: Partial<Record<string, UsageGroupFixture[]>> = {
      execution: ['agex_1', 'agex_2', 'agex_3'].map((key) => ({
        key,
        ...usageFigures(),
      })),
      reasoning: [{ key: 'high', ...total }],
      model: [
        {
          key: 'claude-sonnet-5-5',
          ...usageFigures({ inputTokens: 80_000, outputTokens: 10_000 }),
        },
        {
          key: 'gpt-6-2-sol',
          ...usageFigures({ inputTokens: 20_000, outputTokens: 10_000 }),
        },
      ],
    }
    mocks.summary.mockImplementation(
      async (_orgId: string, { groupBy = 'model' }: UsageSummaryQuery) =>
        answer(usageSummaryOf(groupBy, groups[groupBy]!, total))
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
    for (const text of [
      'AI usage',
      '3',
      'API-price value',
      '$1.50',
      'Paid (estimated)',
      '$0.25',
      '2 requests have no price and are not included.',
      '50%',
      '75%',
      '25%',
      'claude-sonnet-5-5 · high',
      'gpt-6-2-sol · high',
      'Includes delegated work',
    ])
      expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('shows an unknown value as Unknown, never as $0.00, for a Goal', async () => {
    mocks.summary.mockImplementation(
      async (_orgId: string, { groupBy = 'model' }: UsageSummaryQuery) =>
        answer(
          usageSummaryOf(groupBy, [
            {
              key: 'custom-local-model',
              ...usageFigures({
                inputTokens: 10_000,
                outputTokens: 2_000,
                unpricedRequests: 1,
              }),
            },
          ])
        )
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
    expect(
      screen.getByText('1 request has no price and is not included.')
    ).toBeInTheDocument()
  })
})
