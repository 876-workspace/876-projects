import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/reports/runs',
  useSearchParams: () => new URLSearchParams(),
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
  const { container } = render(
    await ReportLibraryData({
      orgId: 'org',
      searchParams: Promise.resolve({ result: 'failed', q: 'retry' }),
    })
  )
  expect(mocks.list).toHaveBeenCalledWith(
    'org',
    expect.objectContaining({ result: 'failed', q: 'retry', limit: 50 })
  )
  const table = screen.getByRole('table')
  expect(
    within(table).getByRole('link', { name: 'Retry review' })
  ).toHaveAttribute('href', '/reports/runs/report')
  expect(within(table).getByText(/Historical model/)).toBeInTheDocument()

  const phoneRow = container.querySelector(
    '[data-slot="data-table-rows"] li.ds-mrow'
  )!
  const phoneLead = phoneRow.querySelector('.ds-mrow-lead') as HTMLElement
  const primaryLink = within(phoneLead).getByRole('link', {
    name: 'Retry review',
  })
  expect(primaryLink).toHaveAttribute('href', '/reports/runs/report')
  expect(primaryLink.closest('p')).toBeNull()

  const issueLink = within(phoneLead).getByRole('link', { name: 'PROJ-1' })
  expect(issueLink).toHaveAttribute('href', '/issues/PROJ-1')
  expect(issueLink.closest('p')).not.toBeNull()

  const runLink = within(phoneLead).getByRole('link', { name: 'Attempt 2' })
  expect(runLink).toHaveAttribute('href', '/runs/run')
  expect(runLink.closest('p')).not.toBeNull()
  expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
    'failed'
  )
  expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
    /Historical model/
  )

  expect(screen.getByRole('button', { name: 'Older reports' })).toHaveAttribute(
    'href',
    '/reports/runs?result=failed&q=retry&startingAfter=report'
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
  expect(
    within(screen.getByRole('table')).getByText(
      'No reports match these filters'
    )
  ).toBeInTheDocument()
  expect(
    within(
      view.container.querySelector(
        '[data-slot="data-table-rows"]'
      ) as HTMLElement
    ).getByText('No reports match these filters')
  ).toBeInTheDocument()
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
  expect(screen.getByText('Run reports unavailable')).toBeInTheDocument()
  expect(
    screen.queryByText('No reports match these filters')
  ).not.toBeInTheDocument()
})
