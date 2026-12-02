// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pushMock = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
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

  it('renders all four delivery KPIs, Console Trend chart, and ranked lists', () => {
    const { container } = render(
      <DeliveryReportView
        report={REPORT}
        projects={[{ id: 'prj_1', name: 'Web' }]}
        units={[{ id: 'unit_1', label: '@876/web' }]}
      />
    )

    const strip = screen.getByRole('region', { name: 'Delivery metrics' })
    expect(within(strip).getByText('Deploys per week')).toBeInTheDocument()
    expect(within(strip).getByText('2.5 / wk')).toBeInTheDocument()
    expect(
      within(strip).getByText('Lead time to production')
    ).toBeInTheDocument()
    expect(within(strip).getByText('2h')).toBeInTheDocument()
    expect(within(strip).getByText('Change failure rate')).toBeInTheDocument()
    expect(within(strip).getByText('25.0%')).toBeInTheDocument()
    expect(within(strip).getByText('Time to restore')).toBeInTheDocument()
    expect(
      within(strip).getByText('Not enough deployments yet')
    ).toBeInTheDocument()

    expect(
      container.querySelector('[data-slot="hatch-columns"]')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('table', { name: 'Succeeded deploys by period' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Weekly volume' })
    ).toBeInTheDocument()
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
