/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  dailyActiveUsers,
  unavailable,
} from '@/design-system/data/dashboard-charts/metric-results.fixture'
import {
  InsightBreakdown,
  InsightList,
  InsightProgress,
  InsightTile,
  InsightValue,
  metricInsight,
} from './index'

describe('InsightTile', () => {
  it('renders ready and stale values', () => {
    const { rerender } = render(
      <InsightTile title="Issues" state={{ kind: 'ready' }}>
        <InsightValue value="12" />
      </InsightTile>
    )
    expect(screen.getByText('12')).toBeInTheDocument()
    rerender(
      <InsightTile title="Issues" state={{ kind: 'stale', asOf: 'noon' }}>
        <InsightValue value="12" />
      </InsightTile>
    )
    expect(screen.getByText('As of noon')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
  })
  it('shows loading and empty without the value', () => {
    const { rerender } = render(
      <InsightTile title="Issues" state={{ kind: 'loading' }}>
        12
      </InsightTile>
    )
    expect(screen.getByRole('region')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('12')).not.toBeInTheDocument()
    rerender(
      <InsightTile
        title="Issues"
        state={{ kind: 'empty', message: 'No issues' }}
      >
        12
      </InsightTile>
    )
    expect(screen.getByText('No issues')).toBeInTheDocument()
    expect(screen.queryByText('12')).not.toBeInTheDocument()
  })
  it('shows error and retry, and unavailable without a value', () => {
    const retry = vi.fn()
    const { rerender } = render(
      <InsightTile
        title="Issues"
        state={{ kind: 'error', message: 'Failed', onRetry: retry }}
      >
        12
      </InsightTile>
    )
    expect(screen.getByRole('status')).toHaveTextContent('—Failed')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
    rerender(
      <InsightTile
        title="Issues"
        state={{ kind: 'unavailable', reason: 'No access' }}
      >
        12
      </InsightTile>
    )
    expect(screen.getByRole('status')).toHaveTextContent('—No access')
    expect(screen.queryByText('12')).not.toBeInTheDocument()
  })
})

it('opens an interactive breakdown segment', () => {
  const select = vi.fn()
  render(
    <InsightBreakdown
      segments={[{ key: 'done', label: 'Done', value: 2, onSelect: select }]}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(select).toHaveBeenCalledTimes(1)
})

describe('metricInsight', () => {
  const options = { label: 'users', direction: 'up-is-good' as const }
  it('formats a result and comparison', () => {
    expect(metricInsight(dailyActiveUsers, options)).toMatchObject({
      state: { kind: 'ready' },
      value: '412',
      change: { text: '+6.18% vs last 7 days', tone: 'good', direction: 'up' },
    })
    expect(
      metricInsight(
        {
          ...dailyActiveUsers,
          groups: [{ ...dailyActiveUsers.groups[0]!, previous: null }],
        },
        options
      ).change
    ).toBeUndefined()
  })
  it('formats percent basis points', () => {
    expect(
      metricInsight(
        {
          ...dailyActiveUsers,
          unit: 'percent',
          groups: [
            { ...dailyActiveUsers.groups[0]!, value: '5250', previous: null },
          ],
        },
        options
      ).value
    ).toBe('52.50%')
  })
  it('maps unavailable reasons without a value', () => {
    expect(metricInsight(unavailable, options)).toEqual({
      state: { kind: 'unavailable', reason: 'Platform did not answer.' },
    })
    expect(
      metricInsight(
        {
          ...unavailable,
          error: { code: 'metrics/module-disabled', message: 'x' },
        },
        options
      )
    ).toEqual({
      state: {
        kind: 'unavailable',
        reason: 'Turned off for this organization',
      },
    })
    expect(
      metricInsight(
        { ...unavailable, error: { code: 'metrics/forbidden', message: 'x' } },
        options
      )
    ).toEqual({
      state: { kind: 'unavailable', reason: "You don't have access" },
    })
  })
})

it('shows empty progress and exposes a meter for measured progress', () => {
  const { rerender } = render(<InsightProgress completed={0} total={0} />)
  expect(screen.getByText('Nothing to measure yet')).toBeInTheDocument()
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  rerender(<InsightProgress completed={52} total={100} />)
  expect(screen.getByRole('meter', { name: 'Completed' })).toHaveAttribute(
    'aria-valuenow',
    '52'
  )
})

it('collapses zero segments and identifies attention without colour alone', () => {
  const { container } = render(
    <>
      <InsightBreakdown
        segments={[
          { key: 'a', label: 'Active', value: 2 },
          { key: 'b', label: 'Blocked', value: 0 },
        ]}
      />
      <InsightValue value="2" tone="warning" />
    </>
  )
  expect(screen.getByText('+1 with none')).toBeInTheDocument()
  expect(screen.queryByText('Blocked')).not.toBeInTheDocument()
  expect(
    container.querySelectorAll(
      '[data-slot="insight-breakdown"] .ds-meter > span'
    )
  ).toHaveLength(1)
  expect(screen.getByText('Attention')).toBeInTheDocument()
})

it('formats metric breakdown values without losing integer precision', () => {
  const result = {
    ...dailyActiveUsers,
    groups: [
      {
        ...dailyActiveUsers.groups[0]!,
        breakdown: [
          { key: 'a', label: 'Done', value: '9007199254740993' },
          { key: 'b', label: 'Blocked', value: '0' },
        ],
      },
    ],
  }
  render(<InsightBreakdown result={result} />)
  expect(screen.getByText(/9,007,199,254,740,993/)).toBeInTheDocument()
  expect(screen.getByText('+1 with none')).toBeInTheDocument()
})

it('renders fractional segment values', () => {
  render(
    <InsightBreakdown
      segments={[
        { key: 'a', label: 'Active', value: 1.5 },
        { key: 'b', label: 'Done', value: 0.5 },
      ]}
    />
  )
  expect(screen.getByText(/1\.5 · 75%/)).toBeInTheDocument()
})

describe('InsightList', () => {
  const rows = ['a', 'b', 'c'].map((key) => ({
    key,
    href: `/x/${key}`,
    title: `Row ${key}`,
  }))
  it('caps the rows and links to see all only when given a destination', () => {
    const { rerender } = render(
      <InsightList rows={rows} maxItems={2} seeAllHref="/x" />
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'See all 3' })).toHaveAttribute(
      'href',
      '/x'
    )
    rerender(<InsightList rows={rows} maxItems={2} />)
    expect(screen.queryByRole('link', { name: /See all/ })).toBeNull()
  })
  it('shows the empty message', () => {
    render(<InsightList rows={[]} emptyMessage="Nothing needs attention." />)
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument()
  })
})
