// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { usageFigures } from './usage-figures-fixtures'
import type { WorkUsage } from './work-usage-model'

const mocks = vi.hoisted(() => ({ preferences: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { list: mocks.preferences } },
}))

const { WorkUsageData } = await import('./work-usage-data')

const usage = (overrides: Partial<WorkUsage> = {}): WorkUsage => ({
  figures: usageFigures({
    inputTokens: 1_500,
    apiValue: '3.4',
    cash: '0',
    cashState: 'none',
  }),
  lines: [],
  ...overrides,
})
const page = async (data: Promise<{ data: WorkUsage; error: null }>) =>
  render(
    <main>
      <h1>The page</h1>
      {await WorkUsageData({ orgId: 'org', projectId: 'prj_1', usage: data })}
    </main>
  )

beforeEach(() => {
  mocks.preferences.mockResolvedValue({
    data: { preferences: [], unknownKeys: [] },
    error: null,
  })
})
afterEach(cleanup)

describe('WorkUsageData', () => {
  it('leaves the page readable when the usage request fails', async () => {
    await page(Promise.reject(new Error('offline')))
    expect(screen.getByRole('heading', { name: 'The page' })).toBeVisible()
    expect(screen.getByText('Usage could not be loaded.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  it('shows the figures, and the lines after the fifth on request', async () => {
    const lines = Array.from({ length: 6 }, (_, index) => ({
      key: `s${index}`,
      label: `Session ${index}`,
      href: `/runs/executions/s${index}`,
      depth: 0,
      tokens: index === 0 ? null : index,
      apiValue: null,
      currency: null,
    }))
    await page(Promise.resolve({ data: usage({ lines }), error: null }))
    expect(screen.getByText('3.40 USD')).toBeVisible()
    expect(screen.getByText('0.00 USD')).toBeVisible()
    // The missing count has words for a screen reader, and is not 0.
    expect(screen.getByText('Not known')).toBeInTheDocument()
    expect(screen.queryByText('Session 5')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByRole('link', { name: 'Session 5' })).toHaveAttribute(
      'href',
      '/runs/executions/s5'
    )
  })

  it('has no panel when usage tracking is off', async () => {
    mocks.preferences.mockResolvedValue({
      data: {
        preferences: [{ key: 'usage.tracking', value: 'off' }],
        unknownKeys: [],
      },
      error: null,
    })
    await page(Promise.resolve({ data: usage(), error: null }))
    expect(screen.queryByRole('region', { name: 'Usage' })).toBeNull()
  })
})
