import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MetricsSummary } from '@/features/platform/types'

import { ProjectsMetricsSummaryPanel } from './metrics-summary-panel.js'

const summary: MetricsSummary = {
  object: 'projects.metrics-summary',
  windows: [
    {
      window: '24h',
      automationRuns: { total: 10, failed: 1 },
      webhookDeliveries: { total: 4, failed: 0 },
      importJobs: { total: 0, failed: 0 },
    },
  ],
}

describe('ProjectsMetricsSummaryPanel', () => {
  it('renders each window as a card', () => {
    render(<ProjectsMetricsSummaryPanel summary={summary} />)

    expect(
      screen.getByRole('heading', { name: 'Last 24 hours' })
    ).toBeInTheDocument()
    expect(document.querySelector('[data-slot="card"]')).toBeInTheDocument()
  })

  it('renders the empty state as a card', () => {
    render(
      <ProjectsMetricsSummaryPanel
        summary={{ object: 'projects.metrics-summary', windows: [] }}
      />
    )

    expect(screen.getByText('No metrics yet')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="card"]')).toBeInTheDocument()
  })
})
