/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PhoneShellHarness } from '@/test/phone-shell-harness'

import { buildCountRankedMetric, buildTrendMetric } from '../dashboard-metrics'
import { DashboardKpiStrip } from './dashboard-kpi-strip'
import { ReportBreadcrumb } from './report-breadcrumb'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { TabbedTrendTile } from './tabbed-trend-tile'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/',
}))

afterEach(() => {
  cleanup()
})

describe('Phase 6 shared dashboard components', () => {
  it('renders DashboardKpiStrip with Console Stat, horizontal phone scroll classes, and optional DeltaPill', () => {
    const { container } = render(
      <DashboardKpiStrip
        label="Summary metrics"
        items={[
          {
            key: 'runs',
            label: 'Runs',
            value: 42,
            delta: { direction: 'up', text: '12.5%', tone: 'good' },
          },
          {
            key: 'failed',
            label: 'Failed',
            value: 3,
            valueTone: 'bad',
          },
        ]}
      />
    )

    const strip = screen.getByRole('region', { name: 'Summary metrics' })
    expect(strip.firstElementChild?.className).toContain(
      'max-md:overflow-x-auto'
    )
    expect(container.querySelectorAll('[data-slot="stat"]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-slot="delta-pill"]')).toHaveLength(
      1
    )
    expect(screen.getByText('3')).toHaveClass('text-bad')
  })

  it('switches tabs in TabbedRankedListTile and renders Console RankedList rows with share bars', () => {
    const { container } = render(
      <TabbedRankedListTile
        title="Usage breakdown"
        size="half"
        tabs={[
          {
            key: 'models',
            label: 'Models',
            metricLabel: 'Runs',
            result: buildCountRankedMetric('models', [
              { key: 'm1', label: 'GPT Sol', value: 8 },
              { key: 'm2', label: 'Gemini Neon', value: 2 },
            ]),
            rowHrefs: {
              m1: '/reports/runs?modelKey=m1',
              m2: '/reports/runs?modelKey=m2',
            },
          },
          {
            key: 'harnesses',
            label: 'Harnesses',
            metricLabel: 'Runs',
            result: buildCountRankedMetric('harnesses', [
              { key: 'h1', label: 'Codex CLI', value: 10 },
            ]),
          },
        ]}
      />
    )

    expect(screen.getByRole('link', { name: 'GPT Sol' })).toHaveAttribute(
      'href',
      '/reports/runs?modelKey=m1'
    )
    expect(container.querySelectorAll('.ds-meter')).toHaveLength(2)

    fireEvent.click(screen.getByRole('tab', { name: 'Harnesses' }))
    expect(screen.getByText('Codex CLI')).toBeInTheDocument()
    expect(screen.queryByText('GPT Sol')).not.toBeInTheDocument()
  })

  it('switches series tabs and displays hover tooltips in TabbedTrendTile', () => {
    const { container } = render(
      <TabbedTrendTile
        title="Daily traffic"
        size="full"
        tabs={[
          {
            key: 'deploys',
            label: 'Deploys',
            result: buildTrendMetric({
              key: 'deploys',
              unit: 'count',
              granularity: 'day',
              buckets: [
                {
                  start: Date.UTC(2026, 10, 1) / 1000,
                  end: Date.UTC(2026, 10, 2) / 1000,
                  value: 4,
                  previous: 2,
                },
                {
                  start: Date.UTC(2026, 10, 2) / 1000,
                  end: Date.UTC(2026, 10, 3) / 1000,
                  value: 7,
                  previous: 5,
                },
              ],
            }),
          },
          {
            key: 'failures',
            label: 'Failures',
            result: buildTrendMetric({
              key: 'failures',
              unit: 'count',
              granularity: 'day',
              buckets: [
                {
                  start: Date.UTC(2026, 10, 1) / 1000,
                  end: Date.UTC(2026, 10, 2) / 1000,
                  value: 1,
                },
              ],
            }),
          },
        ]}
      />
    )

    const columns = container.querySelectorAll(
      '[data-slot="hatch-columns"] [data-tone]'
    )
    expect(columns).toHaveLength(2)
    fireEvent.mouseEnter(columns[0]!.parentElement!)
    expect(screen.getByText(/Current 4/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Failures' }))
    expect(
      screen.getByRole('table', { name: 'Failures by period' })
    ).toBeInTheDocument()
  })

  it('renders desktop breadcrumb and declares the phone back target', () => {
    render(
      <PhoneShellHarness>
        <ReportBreadcrumb current="Time report" />
      </PhoneShellHarness>
    )

    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/reports'
    )
    expect(
      screen.getByRole('link', { name: 'Back to Reports' })
    ).toHaveAttribute('href', '/reports')
  })
})
