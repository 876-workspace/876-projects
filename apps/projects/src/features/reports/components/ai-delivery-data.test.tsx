import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  usageModel: vi.fn(),
  usageProvider: vi.fn(),
  usageHarness: vi.fn(),
  usageRoute: vi.fn(),
  orchestration: vi.fn(),
  retries: vi.fn(),
  outcomes: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    reports: {
      aiDelivery: {
        overview: mocks.overview,
        usage: {
          model: mocks.usageModel,
          provider: mocks.usageProvider,
          harness: mocks.usageHarness,
          route: mocks.usageRoute,
        },
        orchestration: mocks.orchestration,
        retries: mocks.retries,
        outcomes: mocks.outcomes,
      },
    },
  },
}))

const {
  AiDeliveryOverviewData,
  AiDeliveryUsageData,
  AiDeliveryOrchestrationData,
  AiDeliveryRetriesData,
  AiDeliveryOutcomesData,
} = await import('./ai-delivery-data')
async function renderAnalytics() {
  const props = { orgId: 'org_1', period: PERIOD }
  const sections = await Promise.all([
    AiDeliveryOverviewData(props),
    AiDeliveryOrchestrationData(props),
    AiDeliveryRetriesData(props),
    AiDeliveryOutcomesData(props),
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

function ok() {
  for (const mock of [
    mocks.usageProvider,
    mocks.usageHarness,
    mocks.usageRoute,
  ])
    mock.mockResolvedValue({ data: { rows: [] }, error: null })
  mocks.overview.mockResolvedValue({
    data: { totals: { executions: 3, completedExecutions: 2 } },
    error: null,
  })
  mocks.usageModel.mockResolvedValue({
    data: {
      rows: [
        {
          key: 'model-a',
          label: 'Model A',
          executions: 3,
          completed: 2,
          failed: 1,
          finalReports: 1,
          orchestrator: 0,
          implementer: 2,
          reviewer: 1,
          researcher: 0,
          verifier: 0,
          averageDurationMs: 1234,
          distinctRuns: 2,
          distinctIssues: 1,
        },
      ],
    },
    error: null,
  })
  mocks.orchestration.mockResolvedValue({
    data: {
      totals: { executions: 1, childExecutions: 2 },
      models: [],
      harnesses: [],
    },
    error: null,
  })
  mocks.retries.mockResolvedValue({
    data: {
      rows: [
        {
          modelKey: 'model-a',
          harnessKey: 'codex-cli',
          executions: 3,
          retryExecutions: 1,
        },
      ],
    },
    error: null,
  })
  mocks.outcomes.mockResolvedValue({
    data: {
      executions: [{ role: 'implementer', status: 'completed', count: 2 }],
      reports: [{ role: 'implementer', outcome: 'completed', count: 1 }],
    },
    error: null,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  ok()
})

describe('AiDeliveryData', () => {
  it('reads every aggregate over the period the page asked for', async () => {
    await renderAnalytics()

    for (const call of [
      mocks.overview,
      mocks.usageModel,
      mocks.usageProvider,
      mocks.usageHarness,
      mocks.usageRoute,
      mocks.orchestration,
      mocks.retries,
      mocks.outcomes,
    ])
      expect(call).toHaveBeenCalledWith('org_1', { from: 100, to: 200 })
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
      '/reports/delivery?modelKey=model-a'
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
    expect(
      screen.getByRole('heading', { name: 'Outcomes' })
    ).toBeInTheDocument()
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
    mocks.retries.mockResolvedValue({ data: { rows: [] }, error: null })
    mocks.outcomes.mockResolvedValue({
      data: { executions: [], reports: [] },
      error: null,
    })

    await renderAnalytics()

    expect(screen.getByText('No retries')).toBeInTheDocument()
    expect(screen.getByText('No outcomes')).toBeInTheDocument()
  })
})

it('links provider and route usage to supported report filters and preserves unknown attribution', async () => {
  const model = (await mocks.usageModel()).data.rows[0]
  mocks.usageProvider.mockResolvedValue({
    data: { rows: [{ ...model, key: 'openai', label: 'OpenAI' }] },
    error: null,
  })
  mocks.usageRoute.mockResolvedValue({
    data: { rows: [{ ...model, key: 'direct', label: 'Direct' }] },
    error: null,
  })
  mocks.usageHarness.mockResolvedValue({
    data: { rows: [{ ...model, key: 'unknown', label: 'Unknown' }] },
    error: null,
  })
  await renderAnalytics()
  expect(screen.getByRole('link', { name: 'OpenAI' })).toHaveAttribute(
    'href',
    '/reports/delivery?modelProviderKey=openai'
  )
  expect(screen.getByRole('link', { name: 'Direct' })).toHaveAttribute(
    'href',
    '/reports/delivery?routeKey=direct'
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
  expect(mocks.usageModel).toHaveBeenCalledWith('org_1', {
    ...PERIOD,
    projectId: 'prj_1',
  })
  expect(screen.getByRole('link', { name: 'Model A' })).toHaveAttribute(
    'href',
    '/reports/delivery?modelKey=model-a&projectId=prj_1'
  )
  expect(
    screen.getByRole('link', { name: 'Export usage by model CSV' })
  ).toHaveAttribute(
    'href',
    '/api/reports/ai-delivery/usage/model?from=100&to=200&projectId=prj_1'
  )
})
