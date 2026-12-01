// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pushMock = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}))

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="recharts-responsive">{children}</div>
  ),
  BarChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="recharts-barchart">{children}</div>
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Legend: () => null,
  Bar: () => null,
}))

import { DeliveryReportView } from './delivery-report-view.js'

const REPORT = {
  object: 'projects.delivery-report' as const,
  period: { from: 1700000000, to: 1701209600 },
  deploymentFrequency: { value: 2.5, sampleSize: 5, reason: null },
  leadTimeSeconds: { value: 7200, sampleSize: 4, reason: null },
  changeFailureRate: { value: 0.25, sampleSize: 4, reason: null },
  timeToRestoreSeconds: {
    value: null,
    sampleSize: 1,
    reason: 'Not enough deployments yet',
  },
  weeklySeries: [
    { weekStart: 1700000000, deployments: 3, failures: 1 },
    { weekStart: 1700604800, deployments: 2, failures: 0 },
  ],
}

describe('DeliveryReportView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders all four delivery cards and shows reason when below minimum sample size', () => {
    render(
      <DeliveryReportView
        report={REPORT}
        projects={[{ id: 'prj_1', name: 'Web' }]}
        units={[{ id: 'unit_1', label: '@876/web' }]}
      />
    )

    expect(screen.getByText('Deploys per week')).toBeInTheDocument()
    expect(screen.getByText('2.5 / wk')).toBeInTheDocument()
    expect(screen.getByText('Lead time to production')).toBeInTheDocument()
    expect(screen.getByText('2h')).toBeInTheDocument()
    expect(screen.getByText('Change failure rate')).toBeInTheDocument()
    expect(screen.getByText('25.0%')).toBeInTheDocument()
    expect(screen.getByText('Time to restore')).toBeInTheDocument()
    expect(screen.getByText('Not enough deployments yet')).toBeInTheDocument()
    expect(screen.getByTestId('recharts-barchart')).toBeInTheDocument()
  })

  it('updates URL query when project or unit filter changes', () => {
    render(
      <DeliveryReportView
        report={REPORT}
        projects={[{ id: 'prj_1', name: 'Web' }]}
        units={[{ id: 'unit_1', label: '@876/web' }]}
        selectedProjectId="prj_1"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.change(screen.getByLabelText('Unit filter'), {
      target: { value: 'unit_1' },
    })

    expect(pushMock).toHaveBeenCalledWith(
      '/reports/delivery?from=1700000000&to=1701209600&projectId=prj_1&unit=unit_1'
    )
  })
})
