import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  data: vi.fn(),
  costData: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/features/reports/components/report-period-nav', () => ({
  ReportPeriodNav: () => <div>Period filters</div>,
}))
vi.mock('@/features/reports/components/ai-delivery-filters', () => ({
  AiDeliveryFilters: () => (
    <div>
      <h1>AI runs</h1>
      <div>Project filters</div>
    </div>
  ),
}))
vi.mock('@/features/reports/components/report-links', () => ({
  ReportLinks: () => <div>Report navigation</div>,
}))
vi.mock('@/features/reports/components/ai-delivery-cost-data', () => ({
  AiDeliveryCostDashboardData: (props: {
    orgId: string
    period: { from: number; to: number; projectId?: string }
  }) => {
    mocks.costData(props)
    return <div>Cost dashboard</div>
  },
}))
vi.mock('@/features/reports/components/ai-delivery-data', () => {
  const Data = (props: {
    orgId: string
    period: { from: number; to: number }
    dimension?: string
  }) => {
    mocks.data(props)
    return <div>{props.dimension ?? 'aggregate'}</div>
  }
  return {
    AiDeliveryOverviewData: Data,
    AiDeliveryUsageData: Data,
    AiDeliveryOrchestrationData: Data,
    AiDeliveryRetriesData: Data,
    AiDeliveryResultsData: Data,
  }
})

const { default: Page } = await import('./page.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.context.mockResolvedValue({ orgId: 'session_org', userId: 'user' })
})

describe('AI Delivery analytics route', () => {
  it('authorizes delivery access and passes the session organization and period to every section', async () => {
    render(
      await Page({ searchParams: Promise.resolve({ from: '100', to: '200' }) })
    )
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(
      screen.getByRole('heading', { name: 'AI runs' })
    ).toBeInTheDocument()
    expect(mocks.data).toHaveBeenCalledTimes(8)
    for (const [props] of mocks.data.mock.calls)
      expect(props).toMatchObject({
        orgId: 'session_org',
        period: { from: 100, to: 200 },
      })
    expect(mocks.costData).toHaveBeenCalledWith({
      orgId: 'session_org',
      period: { from: 100, to: 200 },
    })
    for (const dimension of ['model', 'provider', 'harness', 'route'])
      expect(mocks.data).toHaveBeenCalledWith(
        expect.objectContaining({ dimension })
      )
  })

  it('does not render data after access is denied', async () => {
    const denied = new Error('denied')
    mocks.access.mockRejectedValueOnce(denied)
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toBe(
      denied
    )
    expect(mocks.context).not.toHaveBeenCalled()
    expect(mocks.data).not.toHaveBeenCalled()
    expect(mocks.costData).not.toHaveBeenCalled()
  })
})

it('propagates the selected project to every independently streamed section', async () => {
  render(
    await Page({
      searchParams: Promise.resolve({
        from: '100',
        to: '200',
        projectId: 'prj_1',
      }),
    })
  )
  expect(mocks.data).toHaveBeenCalledTimes(8)
  for (const [props] of mocks.data.mock.calls)
    expect(props.period).toEqual({ from: 100, to: 200, projectId: 'prj_1' })
  expect(mocks.costData).toHaveBeenCalledWith({
    orgId: 'session_org',
    period: { from: 100, to: 200, projectId: 'prj_1' },
  })
})

it('rejects malformed project filters before loading aggregates', async () => {
  render(
    await Page({
      searchParams: Promise.resolve({ projectId: 'x'.repeat(201) }),
    })
  )
  expect(screen.getByText('Invalid project filter')).toBeInTheDocument()
  expect(mocks.data).not.toHaveBeenCalled()
  expect(mocks.costData).not.toHaveBeenCalled()
})
