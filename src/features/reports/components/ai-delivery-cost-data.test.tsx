/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  projectsList: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: { usage: { summary: mocks.summary } },
    projects: { list: mocks.projectsList },
  },
}))

const { AiDeliveryCostDashboardData } =
  await import('./ai-delivery-cost-data.js')

const PERIOD = {
  from: Date.UTC(2026, 10, 1) / 1000,
  to: Date.UTC(2026, 10, 8) / 1000,
}

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.projectsList.mockResolvedValue({
    data: { data: [{ id: 'prj_1', name: 'Core Platform' }] },
    error: null,
  })
  mocks.summary.mockImplementation(
    async (_orgId: string, query: { groupBy: string; since: string }) => {
      if (query.groupBy === 'day') {
        const isPrev = query.since < '2026-11-01'
        return {
          data: {
            since: query.since,
            until: '2026-11-07',
            groupBy: 'day',
            groups: [
              {
                key: isPrev ? '2026-10-25' : '2026-11-01',
                inputTokens: isPrev ? 1_000 : 13_100,
                cachedInputTokens: isPrev ? 0 : 10_000,
                cacheWrite5mTokens: isPrev ? 0 : 3_000,
                cacheWrite1hTokens: 0,
                outputTokens: 500,
                reasoningTokens: isPrev ? 0 : 100,
                completeness: 'complete',
                incompleteReasons: [],
                incompleteExecutions: 0,
                cost: isPrev ? 1.5 : 3.0,
                costBasis: 'api-equivalent',
                currency: 'USD',
                unpricedObservations: 0,
                cacheHitRate: 0,
                cacheSavings: 0,
              },
            ],
            limits: [],
          },
          error: null,
        }
      }
      if (query.groupBy === 'project') {
        return {
          data: {
            since: '2026-11-01',
            until: '2026-11-07',
            groupBy: 'project',
            groups: [
              {
                key: 'prj_1',
                inputTokens: 2_000,
                cachedInputTokens: 0,
                cacheWrite5mTokens: 0,
                cacheWrite1hTokens: 0,
                outputTokens: 1_000,
                reasoningTokens: 0,
                completeness: 'complete',
                incompleteReasons: [],
                incompleteExecutions: 0,
                cost: 3.0,
                costBasis: 'api-equivalent',
                currency: 'USD',
                unpricedObservations: 0,
                cacheHitRate: 0,
                cacheSavings: 0,
              },
            ],
            limits: [],
          },
          error: null,
        }
      }
      if (query.groupBy === 'model') {
        return {
          data: {
            since: '2026-11-01',
            until: '2026-11-07',
            groupBy: 'model',
            groups: [
              {
                key: 'gpt-6.2-sol',
                inputTokens: 2_000,
                cachedInputTokens: 0,
                cacheWrite5mTokens: 0,
                cacheWrite1hTokens: 0,
                outputTokens: 1_000,
                reasoningTokens: 0,
                completeness: 'complete',
                incompleteReasons: [],
                incompleteExecutions: 0,
                cost: 3.0,
                costBasis: 'api-equivalent',
                currency: 'USD',
                unpricedObservations: 0,
                cacheHitRate: 0,
                cacheSavings: 0,
              },
            ],
            limits: [],
          },
          error: null,
        }
      }
      return {
        data: {
          since: '2026-11-01',
          until: '2026-11-07',
          groupBy: 'harness',
          groups: [
            {
              key: 'codex-cli',
              inputTokens: 2_000,
              cachedInputTokens: 0,
              cacheWrite5mTokens: 0,
              cacheWrite1hTokens: 0,
              outputTokens: 1_000,
              reasoningTokens: 0,
              completeness: 'complete',
              incompleteReasons: [],
              incompleteExecutions: 0,
              cost: 3.0,
              costBasis: 'api-equivalent',
              currency: 'USD',
              unpricedObservations: 0,
              cacheHitRate: 0,
              cacheSavings: 0,
            },
          ],
          limits: [],
        },
        error: null,
      }
    }
  )
})

describe('AiDeliveryCostDashboardData', () => {
  it('renders KPI strip with deltas, daily trend, cost by project, and model/harness ranked lists', async () => {
    const { container } = render(
      await AiDeliveryCostDashboardData({ orgId: 'org_1', period: PERIOD })
    )

    const kpiStrip = screen.getByRole('region', {
      name: 'AI token and cost usage',
    })
    expect(within(kpiStrip).getByText('13.6K')).toBeInTheDocument()
    expect(within(kpiStrip).getByText('$3.00')).toBeInTheDocument()
    expect(
      kpiStrip.querySelectorAll('[data-slot="delta-pill"]').length
    ).toBeGreaterThan(0)

    expect(
      container.querySelector('[data-slot="hatch-columns"]')
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Core Platform' })).toHaveAttribute(
      'href',
      `/reports/ai-delivery?from=${PERIOD.from}&to=${PERIOD.to}&projectId=prj_1`
    )

    const agentTile = screen.getByRole('region', {
      name: 'Usage by model and harness',
    })
    expect(within(agentTile).getByText('gpt-6.2-sol')).toBeInTheDocument()
    fireEvent.click(within(agentTile).getByRole('tab', { name: 'Harnesses' }))
    expect(within(agentTile).getByText('codex-cli')).toBeInTheDocument()
  })

  it('renders nothing when all usage summary calls fail', async () => {
    mocks.summary.mockResolvedValue({
      data: null,
      error: { code: 'unavailable', message: 'Unavailable' },
    })
    const { container } = render(
      await AiDeliveryCostDashboardData({ orgId: 'org_1', period: PERIOD })
    )
    expect(container.firstChild).toBeNull()
  })
})
