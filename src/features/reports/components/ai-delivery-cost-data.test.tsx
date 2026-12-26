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
import type { UsageSummaryQuery } from '@876/projects/contracts'
import {
  usageFigures,
  usageSummaryOf,
} from '@/features/usage/usage-figures-fixtures'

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
    async (_orgId: string, { groupBy = 'day', since = '' }: UsageSummaryQuery) => {
      const previous = since < '2026-11-01'
      const key = {
        day: previous ? '2026-10-25' : '2026-11-01',
        project: 'prj_1',
        model: 'gpt-6.2-sol',
        harness: 'codex-cli',
      }[groupBy as 'day']
      const figures = usageFigures(
        previous
          ? { inputTokens: 1_000, outputTokens: 500, apiValue: '1.5' }
          : {
              inputTokens: 13_100,
              cachedInputTokens: 10_000,
              cacheWrite5mTokens: 3_000,
              outputTokens: 500,
              reasoningTokens: 100,
              apiValue: '3',
            }
      )
      return {
        data: usageSummaryOf(groupBy, [{ key, ...figures }], figures),
        error: null,
      }
    }
  )
})

describe('AiDeliveryCostDashboardData', () => {
  it('renders KPI strip with deltas, daily trend, cost by project, and model/harness ranked lists', async () => {
    const { container } = render(
      await AiDeliveryCostDashboardData({
        orgId: 'org_1',
        period: PERIOD,
        historyIsOffered: true,
      })
    )

    const kpiStrip = screen.getByRole('region', {
      name: 'AI token usage and value',
    })
    expect(within(kpiStrip).getByText('13.6k')).toBeInTheDocument()
    expect(within(kpiStrip).getByText('3.00 USD')).toBeInTheDocument()
    expect(
      kpiStrip.querySelectorAll('[data-slot="delta-pill"]').length
    ).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Open history' })).toHaveAttribute(
      'href',
      '/fleet/usage/history?since=2026-11-01&until=2026-11-07'
    )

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
      await AiDeliveryCostDashboardData({
        orgId: 'org_1',
        period: PERIOD,
        historyIsOffered: true,
      })
    )
    expect(container.firstChild).toBeNull()
  })
})
