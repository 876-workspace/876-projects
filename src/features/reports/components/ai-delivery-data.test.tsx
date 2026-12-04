import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReportRunQuery } from '@876/projects/reports'
import { reportResult } from '@/test/report-results'

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  usageModel: vi.fn(),
  usageProvider: vi.fn(),
  usageHarness: vi.fn(),
  usageRoute: vi.fn(),
  orchestration: vi.fn(),
  retries: vi.fn(),
  executionResults: vi.fn(),
  reportResults: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => {
  // Routes each run query to the mock of the section that sends it.
  const run = (orgId: string, query: ReportRunQuery) => {
    const section =
      query.key === 'execution-summary'
        ? query.filters
          ? mocks.reportResults
          : query.group
            ? mocks.executionResults
            : mocks.overview
        : {
            'model-usage': mocks.usageModel,
            'provider-usage': mocks.usageProvider,
            'harness-usage': mocks.usageHarness,
            'route-usage': mocks.usageRoute,
            orchestration: mocks.orchestration,
            'execution-retries': mocks.retries,
          }[query.key]!
    return section(orgId, query)
  }
  return { projects: { reports: { run, runAll: run } } }
})

const {
  AiDeliveryOverviewData,
  AiDeliveryUsageData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryResultsData,
} = await import('./ai-delivery-data.js')
async function renderAnalytics() {
  const props = { orgId: 'org_1', period: PERIOD }
  const sections = await Promise.all([
    AiDeliveryOverviewData(props),
    AiDeliveryOrchestrationData(props),
    AiDeliveryRetriesData(props),
    AiDeliveryResultsData(props),
    ...(['model', 'provider', 'harness', 'route'] as const).map((dimension) =>
      AiDeliveryUsageData({ ...props, dimension })
    ),
  ])
  render(
    <>
      {sections.map((section, index) => (
        <div key={index}>{section}</div>
      ))}
    </>
  )
}

const PERIOD = { from: 100, to: 200 }

const answer = (...args: Parameters<typeof reportResult>) => ({
  data: reportResult(...args),
  error: null,
})

const MODEL_ROW = {
  key: 'model-a',
  label: 'Model A',
  executions: 3,
  completed: 2,
  failed: 1,
  'final-reports': 1,
  orchestrator: 0,
  implementer: 2,
  reviewer: 1,
  researcher: 0,
  verifier: 0,
  'average-duration-ms': 1234,
  'distinct-runs': 2,
  'distinct-issues': 1,
}

function ok() {
  for (const mock of [
    mocks.usageProvider,
    mocks.usageHarness,
    mocks.usageRoute,
  ])
    mock.mockResolvedValue(answer([]))
  mocks.overview.mockResolvedValue(
    answer([], {
      totals: [
        {
          currency: null,
          cells: { records: 3, executions: 3, 'completed-executions': 2 },
        },
      ],
    })
  )
  mocks.usageModel.mockResolvedValue(answer([MODEL_ROW]))
  mocks.orchestration.mockResolvedValue(
    answer([], {
      totals: [
        { currency: null, cells: { executions: 1, 'child-executions': 2 } },
      ],
    })
  )
  mocks.retries.mockResolvedValue(
    answer([
      { issue: 'iss_1', identifier: 'ALPHA-1', title: 'First', executions: 3 },
    ])
  )
  mocks.executionResults.mockResolvedValue(
    answer([{ role: 'implementer', outcome: 'completed', records: 2 }])
  )
  mocks.reportResults.mockResolvedValue(
    answer([{ role: 'implementer', outcome: 'completed', records: 1 }])
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  ok()
})

describe('AiDeliveryData', () => {
  it('reads every aggregate over the period the page asked for', async () => {
    await renderAnalytics()

    for (const call of Object.values(mocks))
      expect(call).toHaveBeenCalledWith(
        'org_1',
        expect.objectContaining({
          scope: { type: 'organization' },
          period: { key: 'custom', from: 100, to: 200 },
        })
      )
  })

  it('renders server aggregates without client-side reduction', async () => {
    await renderAnalytics()

    expect(
      screen.getByRole('heading', { name: 'Overview' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Usage by model' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Model A' })).toHaveAttribute(
      'href',
      '/reports/runs?modelKey=model-a'
    )
    for (const name of [
      'Usage by provider',
      'Usage by harness',
      'Usage by route',
    ])
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Orchestration' })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Retries' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Results' })).toBeInTheDocument()
  })

  it('keeps other sections mounted when one aggregate fails', async () => {
    mocks.usageModel.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'No org.' },
    })

    await renderAnalytics()

    expect(
      screen.getByText('Model usage could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('Overview')).toBeInTheDocument()
    expect(screen.getByText('Orchestration')).toBeInTheDocument()
  })

  it('renders empty states as text rather than empty tables', async () => {
    mocks.retries.mockResolvedValue(answer([]))
    mocks.executionResults.mockResolvedValue(answer([]))
    mocks.reportResults.mockResolvedValue(answer([]))

    await renderAnalytics()

    expect(screen.getByText('No retries')).toBeInTheDocument()
    expect(screen.getByText('No results')).toBeInTheDocument()
  })
})

it('links provider and route usage to supported report filters and preserves unknown attribution', async () => {
  const row = (key: string, label: string) =>
    answer([{ ...MODEL_ROW, key, label }])
  mocks.usageProvider.mockResolvedValue(row('openai', 'OpenAI'))
  mocks.usageRoute.mockResolvedValue(row('direct', 'Direct'))
  mocks.usageHarness.mockResolvedValue(row('unknown', 'Unknown'))
  await renderAnalytics()
  expect(screen.getByRole('link', { name: 'OpenAI' })).toHaveAttribute(
    'href',
    '/reports/runs?modelProviderKey=openai'
  )
  expect(screen.getByRole('link', { name: 'Direct' })).toHaveAttribute(
    'href',
    '/reports/runs?routeKey=direct'
  )
  expect(
    screen.queryByRole('link', { name: 'Unknown' })
  ).not.toBeInTheDocument()
})

it('loads overview independently of a pending usage request', async () => {
  mocks.usageModel.mockImplementationOnce(() => new Promise(() => {}))
  void AiDeliveryUsageData({
    orgId: 'org_1',
    period: PERIOD,
    dimension: 'model',
  })
  render(await AiDeliveryOverviewData({ orgId: 'org_1', period: PERIOD }))
  expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
})

it('preserves project scope in CSV and report-history links', async () => {
  render(
    await AiDeliveryUsageData({
      orgId: 'org_1',
      period: { ...PERIOD, projectId: 'prj_1' },
      dimension: 'model',
    })
  )
  expect(mocks.usageModel).toHaveBeenCalledWith(
    'org_1',
    expect.objectContaining({ scope: { type: 'project', id: 'prj_1' } })
  )
  expect(screen.getByRole('link', { name: 'Model A' })).toHaveAttribute(
    'href',
    '/reports/runs?modelKey=model-a&projectId=prj_1'
  )
  expect(
    screen.getByRole('link', { name: 'Export usage by model CSV' })
  ).toHaveAttribute(
    'href',
    '/api/reports/ai-delivery/usage/model?from=100&to=200&projectId=prj_1'
  )
})
