import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  data: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@876/ui/resource-toolbar', () => ({
  ResourceToolbar: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock('@876/projects-ui/reports/report-period-nav', () => ({
  ReportPeriodNav: () => <div>Period filters</div>,
}))
vi.mock('@/features/reports/components/ai-delivery-filters', () => ({
  AiDeliveryFilters: () => <div>Project filters</div>,
}))
vi.mock('@/features/reports/components/report-links', () => ({
  ReportLinks: () => <div>Report navigation</div>,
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
    AiDeliveryOutcomesData: Data,
  }
})
const { default: Page } = await import('./page')
beforeEach(() => {
  vi.clearAllMocks()
  mocks.context.mockResolvedValue({ orgId: 'session_org' })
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
      screen.getByRole('heading', { name: 'AI Delivery' })
    ).toBeInTheDocument()
    expect(mocks.data).toHaveBeenCalledTimes(8)
    for (const [props] of mocks.data.mock.calls)
      expect(props).toMatchObject({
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
})
it('rejects malformed project filters before loading aggregates', async () => {
  render(
    await Page({
      searchParams: Promise.resolve({ projectId: 'x'.repeat(201) }),
    })
  )
  expect(screen.getByText('Invalid project filter')).toBeInTheDocument()
  expect(mocks.data).not.toHaveBeenCalled()
})
