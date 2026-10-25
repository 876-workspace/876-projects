import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { reports: { list: mocks.list } } },
}))
const { ReportLibraryData } = await import('./report-library-data.js')
beforeEach(() => vi.resetAllMocks())
it('passes tenant filters and renders historical summary navigation without bodies', async () => {
  mocks.list.mockResolvedValue({
    data: {
      data: [
        {
          id: 'report',
          title: 'Retry review',
          issueIdentifier: 'PROJ-1',
          runId: 'run',
          runNumber: 2,
          projectKey: 'PROJ',
          modelKey: 'retired-model',
          rawModelIdentifier: 'Historical model',
          modelProviderKey: null,
          harnessKey: 'old-harness',
          routeKey: null,
          role: 'reviewer',
          kind: 'review',
          status: 'final',
          result: 'failed',
          submittedAt: 100,
          summary: 'Independent findings',
        },
      ],
      has_more: true,
    },
    error: null,
  })
  render(
    await ReportLibraryData({
      orgId: 'org',
      searchParams: Promise.resolve({ result: 'failed', q: 'retry' }),
    })
  )
  expect(mocks.list).toHaveBeenCalledWith(
    'org',
    expect.objectContaining({ result: 'failed', q: 'retry', limit: 50 })
  )
  expect(screen.getByRole('link', { name: 'Retry review' })).toHaveAttribute(
    'href',
    '/reports/delivery/report'
  )
  expect(screen.getByText(/Historical model/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Older reports' })).toHaveAttribute(
    'href',
    '/reports/delivery?result=failed&q=retry&startingAfter=report'
  )
})
it('rejects invalid query before making an API request', async () => {
  render(
    await ReportLibraryData({
      orgId: 'org',
      searchParams: Promise.resolve({ role: 'invented' }),
    })
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid report filters')
  expect(mocks.list).not.toHaveBeenCalled()
})
it('distinguishes empty results from API failure', async () => {
  mocks.list.mockResolvedValue({
    data: { data: [], has_more: false },
    error: null,
  })
  const view = render(
    await ReportLibraryData({
      orgId: 'org',
      searchParams: Promise.resolve({}),
    })
  )
  expect(screen.getByText('No reports match these filters')).toBeInTheDocument()
  view.unmount()
  mocks.list.mockResolvedValue({
    data: null,
    error: { code: 'projects/not-found', message: 'Unavailable' },
  })
  render(
    await ReportLibraryData({
      orgId: 'org',
      searchParams: Promise.resolve({}),
    })
  )
  expect(screen.getByText('Delivery reports unavailable')).toBeInTheDocument()
  expect(
    screen.queryByText('No reports match these filters')
  ).not.toBeInTheDocument()
})
