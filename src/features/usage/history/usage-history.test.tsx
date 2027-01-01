// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

import { usageFigures, usageSummaryOf } from '../usage-figures-fixtures'

const mocks = vi.hoisted(() => ({ summary: vi.fn(), push: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: { usage: { summary: mocks.summary } },
    preferences: {
      list: async () => ({
        data: { preferences: [], unknownKeys: [] },
        error: null,
      }),
    },
    projects: {
      list: async () => ({
        data: { data: [{ id: 'prj_1', name: 'Core Platform' }] },
        error: null,
      }),
    },
  },
}))

const { UsageHistoryData } = await import('./usage-history-data')
const { historyView } = await import('./usage-history-query')

const figures = usageFigures({
  inputTokens: 1_500,
  apiValue: '3.4',
  cash: '0',
  cashState: 'none',
  executions: 340,
  incompleteExecutions: 12,
  completeness: 'partial',
})

beforeEach(() => {
  mocks.push.mockReset()
  mocks.summary.mockReset()
  mocks.summary.mockImplementation(async (_orgId, { splitBy }) => {
    const summary = usageSummaryOf(
      'day',
      [{ key: '2026-12-05', ...figures }],
      figures
    )
    const names = { key: 'prj_1', label: 'Core Platform' }
    return {
      data: splitBy
        ? {
            ...summary,
            groups: summary.groups.map((group) => ({
              ...group,
              split: [{ ...names, figures }],
            })),
            splitGroups: [{ ...names, ...figures }],
          }
        : summary,
      error: null,
    }
  })
})
afterEach(cleanup)

const open = async (params: Record<string, string>) =>
  render(
    await UsageHistoryData({
      orgId: 'org_1',
      view: historyView(params, new Date('2026-12-26T10:00:00Z')),
      canEditSettings: true,
      canOpenReports: true,
    })
  )

describe('UsageHistory', () => {
  it('opens the range and the measure of the URL', async () => {
    await open({
      since: '2026-12-04',
      until: '2026-12-06',
      measure: 'tokens',
    })
    expect(mocks.summary.mock.calls.map(([, query]) => query)).toEqual([
      {
        since: '2026-12-04',
        until: '2026-12-06',
        groupBy: 'day',
        splitBy: 'project',
        rankBy: 'tokens',
      },
      { since: '2026-12-01', until: '2026-12-03', groupBy: 'day' },
    ])
    expect(screen.getByText('Dec 4 – 6, 2026 · Days in UTC')).toBeVisible()
    expect(screen.getByText('Incomplete: 12 of 340 sessions.')).toBeVisible()
    const chart = screen.getByRole('table', { name: 'Tokens by project' })
    expect(
      within(chart)
        .getAllByRole('row')
        .map((row) => row.textContent)
    ).toEqual([
      'PeriodCore PlatformTotal',
      'Dec 4No usageNo usage',
      'Dec 51,5001,500',
      'Dec 6No usageNo usage',
    ])

    // The answer holds the other measures of one project.
    fireEvent.click(screen.getByRole('button', { name: 'API-price value' }))
    expect(
      within(
        screen.getByRole('table', { name: 'API-price value by project' })
      ).getAllByRole('cell', { name: '3.40 USD' })
    ).toHaveLength(2)
    expect(window.location.search).toBe('?since=2026-12-04&until=2026-12-06')
    expect(mocks.push).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '7 days' }))
    expect(mocks.push).toHaveBeenCalledWith('/fleet/usage/history?range=7d', {
      scroll: false,
    })
  })

  it('keeps the controls when the usage cannot be loaded', async () => {
    mocks.summary.mockRejectedValue(new Error('offline'))
    await open({})
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
    expect(screen.getByRole('group', { name: 'Range' })).toBeVisible()
  })
})
