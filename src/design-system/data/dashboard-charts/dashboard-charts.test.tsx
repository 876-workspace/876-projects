/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { MetricGroup, MetricResultOk } from '@876/projects/metrics'

import {
  appEnrollments,
  emptySeries,
  platformRevenue,
  platformRevenueByApp,
  receivablesAging,
  signInFailures,
  signups,
  unavailable,
} from './metric-results.fixture'

import { DonutLegend } from './donut-legend'
import { GroupedBars } from './grouped-bars'
import { Headline } from './headline'
import { RankedList } from './ranked-list'
import { SegmentedBar } from './segmented-bar'
import { Trend } from './trend'

const HUGE = '9007199254740993'
const huge: MetricResultOk = {
  ...platformRevenue,
  groups: [
    {
      currency: 'JMD',
      value: HUGE,
      previous: null,
      series: [
        {
          start: 1_700_000_000,
          end: 1_700_086_400,
          value: HUGE,
          previous: null,
        },
      ],
      breakdown: [{ key: 'a', label: 'Big', value: HUGE }],
    } satisfies MetricGroup,
  ],
}

describe('Headline', () => {
  it('renders a Stat with a DeltaPill and the comparison label', () => {
    const { container } = render(
      <Headline
        result={signups}
        label="Signups"
        direction="up-is-good"
        size="card"
        comparisonLabel="vs Oct 25 to 31"
      />
    )
    expect(container.querySelector('[data-slot="stat"]')).toHaveAttribute(
      'data-variant',
      'hero'
    )
    expect(container.querySelector('[data-slot="delta-pill"]')).toHaveAttribute(
      'data-direction',
      'up'
    )
    expect(screen.getByText('vs Oct 25 to 31')).toBeInTheDocument()
  })

  it('uses the compact stat at kpi size and tones a rise in failures as bad', () => {
    const { container } = render(
      <Headline
        result={signInFailures}
        label="Failures"
        direction="down-is-good"
        size="kpi"
      />
    )
    expect(container.querySelector('[data-slot="stat"]')).toHaveAttribute(
      'data-variant',
      'default'
    )
    expect(container.querySelector('[data-slot="delta-pill"]')).toHaveAttribute(
      'data-tone',
      'negative'
    )
    expect(container.querySelector('[data-slot="hatch-columns"]')).toBeNull()
  })

  it('hatches only the current, unfinished bucket and lists every bucket for screen readers', () => {
    const { container } = render(
      <Headline
        result={signups}
        label="Signups"
        direction="up-is-good"
        size="card"
      />
    )
    const hatched = container.querySelectorAll('.ds-hatch')
    expect(hatched).toHaveLength(1)
    expect(hatched[0]).toHaveAttribute('data-current', 'true')
    const table = screen.getByRole('table', { name: 'Signups by period' })
    expect(within(table).getAllByRole('row')).toHaveLength(8)
  })

  it('handles empty and unavailable', () => {
    const { rerender } = render(
      <Headline
        result={signups}
        label="Signups"
        direction="up-is-good"
        size="card"
        currency="JMD"
      />
    )
    rerender(
      <Headline
        result={unavailable}
        label="Signups"
        direction="up-is-good"
        size="card"
      />
    )
    expect(screen.getByRole('status')).toBeVisible()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('prints a huge value exactly', () => {
    render(
      <Headline
        result={huge}
        label="Revenue"
        direction="up-is-good"
        size="kpi"
        currency="JMD"
      />
    )
    expect(screen.getByText('JMD 90,071,992,547,409.93')).toBeVisible()
  })
})

describe('Trend', () => {
  it('lists every bucket and handles empty, unavailable and huge values', () => {
    const { rerender } = render(
      <Trend result={signups} label="Signups" size="half" />
    )
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      8
    )
    rerender(<Trend result={emptySeries} label="Signups" size="half" />)
    expect(screen.getByText('Nothing in this period.')).toBeVisible()
    rerender(<Trend result={unavailable} label="Signups" size="half" />)
    expect(screen.getByRole('status')).toBeVisible()
    rerender(<Trend result={huge} label="Revenue" size="half" currency="JMD" />)
    expect(screen.getByRole('table')).toHaveTextContent(
      'JMD 90,071,992,547,409.93'
    )
  })
})

describe('GroupedBars', () => {
  it('shows totals, hatch columns and the table; states for empty and unavailable', () => {
    const series = [
      { key: 'signups', label: 'Signups', result: signups },
      { key: 'revenue', label: 'Revenue', result: platformRevenue },
    ]
    const { rerender } = render(
      <GroupedBars
        label="Mix"
        size="wide"
        currency="JMD"
        series={[series[0]!]}
      />
    )
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Signups',
    ])
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      8
    )
    rerender(
      <GroupedBars
        label="Mix"
        size="half"
        currency="JMD"
        series={[{ key: 'x', label: 'X', result: emptySeries }]}
      />
    )
    expect(screen.getByText('No JMD activity in this period.')).toBeVisible()
    rerender(
      <GroupedBars
        label="Mix"
        size="half"
        series={[series[0]!, { key: 'x', label: 'X', result: unavailable }]}
      />
    )
    expect(screen.getByRole('status')).toBeVisible()
    rerender(
      <GroupedBars
        label="Mix"
        size="wide"
        currency="JMD"
        series={[{ key: 'h', label: 'Huge', result: huge }]}
      />
    )
    expect(
      screen.getAllByText('JMD 90,071,992,547,409.93').length
    ).toBeGreaterThan(0)
  })
})

describe('SegmentedBar', () => {
  it('runs overdue buckets amber into pink, all solid', () => {
    const { container } = render(
      <SegmentedBar
        result={receivablesAging}
        label="Receivables"
        currency="JMD"
      />
    )
    const tone = (key: string) =>
      container
        .querySelector(`[data-bucket="${key}"]`)!
        .getAttribute('data-tone')
    expect(tone('current')).toBe('info')
    expect(tone('1-15')).toBe('warning')
    expect(tone('45-plus')).toBe('negative')
    expect(container.querySelectorAll('.ds-hatch')).toHaveLength(0)
    expect(screen.getByText('Overdue')).toBeVisible()
  })

  it('shows USD, empty, unavailable and huge totals', () => {
    const { rerender } = render(
      <SegmentedBar
        result={receivablesAging}
        label="Receivables"
        currency="USD"
      />
    )
    expect(screen.getByText(/Total unpaid/)).toHaveTextContent('US$')
    rerender(
      <SegmentedBar
        result={receivablesAging}
        label="Receivables"
        currency="EUR"
      />
    )
    expect(screen.getByText('No EUR activity in this period.')).toBeVisible()
    rerender(<SegmentedBar result={unavailable} label="Receivables" />)
    expect(screen.getByRole('status')).toBeVisible()
    rerender(
      <SegmentedBar
        result={{
          ...huge,
          groups: [
            {
              ...huge.groups[0]!,
              series: null,
              breakdown: [{ key: 'current', label: 'Current', value: HUGE }],
            },
          ],
        }}
        label="Receivables"
        currency="JMD"
      />
    )
    expect(
      screen.getAllByText(/90,071,992,547,409\.93/).length
    ).toBeGreaterThan(0)
  })
})

describe('DonutLegend', () => {
  it('lists slices as FactRows with shares, plus Other', () => {
    const { container } = render(
      <DonutLegend
        result={platformRevenueByApp}
        label="Revenue by app"
        size="card"
        currency="JMD"
      />
    )
    const rows = container.querySelectorAll('[data-slot="fact-row"]')
    expect(rows).toHaveLength(4)
    expect(rows[3]).toHaveTextContent('Other')
    expect(rows[0]).toHaveTextContent('Invoice')
  })

  it('handles empty, unavailable and huge values', () => {
    const { rerender } = render(
      <DonutLegend result={emptySeries} label="Revenue" size="card" />
    )
    expect(screen.getByText('Nothing in this period.')).toBeVisible()
    rerender(<DonutLegend result={unavailable} label="Revenue" size="card" />)
    expect(screen.getByRole('status')).toBeVisible()
    rerender(
      <DonutLegend result={huge} label="Revenue" size="half" currency="JMD" />
    )
    expect(
      screen.getAllByText(/90,071,992,547,409\.93/).length
    ).toBeGreaterThan(0)
  })
})

describe('RankedList', () => {
  it('shows five rows at card, all at half, and a share bar per row', () => {
    const { container, rerender } = render(
      <RankedList
        result={appEnrollments}
        label="Enrollments"
        size="card"
        moreHref="/apps"
      />
    )
    expect(container.querySelectorAll('[data-slot="ranked-row"]')).toHaveLength(
      5
    )
    expect(container.querySelectorAll('.ds-meter')).toHaveLength(5)
    expect(screen.getByRole('link', { name: '1 more' })).toHaveAttribute(
      'href',
      '/apps'
    )
    rerender(
      <RankedList result={appEnrollments} label="Enrollments" size="half" />
    )
    expect(container.querySelectorAll('[data-slot="ranked-row"]')).toHaveLength(
      6
    )
  })

  it('honours limit and handles empty, unavailable and huge values', () => {
    const { container, rerender } = render(
      <RankedList
        result={signInFailures}
        label="Failures"
        size="card"
        limit={3}
      />
    )
    expect(container.querySelectorAll('[data-slot="ranked-row"]')).toHaveLength(
      3
    )
    rerender(<RankedList result={emptySeries} label="Failures" size="card" />)
    expect(screen.getByText('Nothing in this period.')).toBeVisible()
    rerender(<RankedList result={unavailable} label="Failures" size="card" />)
    expect(screen.getByRole('status')).toBeVisible()
    rerender(
      <RankedList result={huge} label="Revenue" size="card" currency="JMD" />
    )
    expect(screen.getByText('JMD 90,071,992,547,409.93')).toBeVisible()
  })
})
