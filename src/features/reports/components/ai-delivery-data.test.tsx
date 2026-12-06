import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReportRunQuery } from '@876/projects/reports'
import { reportResult } from '@/test/report-results'

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  usageDeveloper: vi.fn(),
  usageFamilyRoot: vi.fn(),
  usageFamily: vi.fn(),
  usageModel: vi.fn(),
  usageEffort: vi.fn(),
  usageModelEffort: vi.fn(),
  usageProvider: vi.fn(),
  usageHarness: vi.fn(),
  usageRoute: vi.fn(),
  orchestration: vi.fn(),
  retries: vi.fn(),
  executionResults: vi.fn(),
  reportResults: vi.fn(),
  usageSummary: vi.fn(),
  catalogFamily: vi.fn(),
  catalogFamilies: vi.fn(),
  catalogDeveloper: vi.fn(),
  catalogModel: vi.fn(),
}))

vi.mock('@/ai/catalog/model-name', () => ({
  ModelName: ({
    modelKey,
    name,
    effort,
    showEffort,
  }: {
    modelKey: string | null
    name?: string | null
    effort?: string | null
    showEffort?: boolean
  }) => (
    <span data-testid="model-name" data-model-key={modelKey ?? ''}>
      {name ?? modelKey ?? 'Unknown model'}
      {showEffort && effort ? ` · ${effort}` : ''}
    </span>
  ),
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
            'developer-usage': mocks.usageDeveloper,
            'family-root-usage': mocks.usageFamilyRoot,
            'family-usage': mocks.usageFamily,
            'model-usage': mocks.usageModel,
            'effort-usage': mocks.usageEffort,
            'model-effort-usage': mocks.usageModelEffort,
            'provider-usage': mocks.usageProvider,
            'harness-usage': mocks.usageHarness,
            'route-usage': mocks.usageRoute,
            orchestration: mocks.orchestration,
            'execution-retries': mocks.retries,
          }[query.key]!
    return section(orgId, query)
  }
  return {
    projects: {
      reports: { run, runAll: run },
      delivery: {
        usage: { summary: mocks.usageSummary },
        catalog: {
          family: mocks.catalogFamily,
          families: mocks.catalogFamilies,
          developer: mocks.catalogDeveloper,
          model: mocks.catalogModel,
        },
      },
    },
  }
})

const {
  AiDeliveryHeadlineData,
  AiDeliveryBreakdownData,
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
  requested: false,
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
  'input-tokens': 120_000,
  'cached-input-tokens': 60_000,
  'output-tokens': 25_000,
  'reasoning-tokens': 5_000,
  cost: '2.50000000',
  'unpriced-executions': 1,
  'cost-basis': 'api-equivalent',
}

function ok() {
  for (const mock of [
    mocks.usageDeveloper,
    mocks.usageFamilyRoot,
    mocks.usageFamily,
    mocks.usageEffort,
    mocks.usageModelEffort,
    mocks.usageProvider,
    mocks.usageHarness,
    mocks.usageRoute,
  ])
    mock.mockResolvedValue(answer([]))
  mocks.usageSummary.mockResolvedValue({
    data: {
      since: '1970-01-01',
      until: '1970-01-01',
      groupBy: 'model',
      groups: [
        {
          key: 'model-a',
          inputTokens: 100_000,
          cachedInputTokens: 60_000,
          cacheWriteTokens: 0,
          outputTokens: 25_000,
          reasoningTokens: 5_000,
          cost: 2.5,
          costBasis: 'api-equivalent',
          currency: 'USD',
          unpricedObservations: 1,
          cacheHitRate: 0.6,
          cacheSavings: 0.45,
        },
      ],
      limits: [],
    },
    error: null,
  })
  mocks.catalogFamily.mockResolvedValue({ data: null, error: null })
  mocks.catalogFamilies.mockResolvedValue({
    data: { object: 'list', data: [], has_more: false },
    error: null,
  })
  mocks.catalogDeveloper.mockResolvedValue({ data: null, error: null })
  mocks.catalogModel.mockResolvedValue({ data: null, error: null })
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

    for (const call of [
      mocks.overview,
      mocks.usageModel,
      mocks.usageProvider,
      mocks.usageHarness,
      mocks.usageRoute,
      mocks.orchestration,
      mocks.retries,
      mocks.executionResults,
      mocks.reportResults,
    ])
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
    const modelName = screen
      .getAllByTestId('model-name')
      .find((el) => el.getAttribute('data-model-key') === 'model-a')
    expect(modelName).toHaveTextContent('Model A')
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/reports/runs?modelKey=model-a'
    )
    expect(screen.getByText('$2.50')).toBeInTheDocument()
    expect(screen.getByText('API-equivalent')).toBeInTheDocument()
    expect(screen.getByText('excludes 1 unpriced')).toBeInTheDocument()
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
  expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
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

describe('AiDeliveryHeadlineData and AiDeliveryBreakdownData', () => {
  it('renders headline KPIs including executions, models used, API-equivalent cost with unpriced note, and cache hit rate', async () => {
    render(await AiDeliveryHeadlineData({ orgId: 'org_1', period: PERIOD }))
    expect(screen.getByText('Executions')).toBeInTheDocument()
    expect(screen.getByText('Models used')).toBeInTheDocument()
    expect(screen.getByText('API-equivalent cost')).toBeInTheDocument()
    expect(screen.getByText('$2.50')).toBeInTheDocument()
    expect(
      screen.getByText('API-equivalent · excludes 1 unpriced')
    ).toBeInTheDocument()
    expect(screen.getByText('Cache hit rate')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
  })

  it('renders the breakdown selector, breadcrumb trail, requested effort marker, and drill-down links', async () => {
    mocks.catalogDeveloper.mockResolvedValue({
      data: {
        object: 'projects.ai-developer-detail',
        developer: { key: 'anthropic', name: 'Anthropic' },
        families: [],
        providers: [],
      },
      error: null,
    })
    mocks.catalogFamily.mockResolvedValue({
      data: {
        object: 'projects.ai-model-family-detail',
        family: {
          key: 'claude-sonnet',
          name: 'Claude Sonnet',
          developerOrgKey: 'anthropic',
          parentKey: 'claude',
          modelCount: 2,
          childCount: 0,
        },
        path: [
          { key: 'claude', name: 'Claude' },
          { key: 'claude-sonnet', name: 'Claude Sonnet' },
        ],
        children: [],
        models: [],
      },
      error: null,
    })
    mocks.usageEffort.mockResolvedValue(
      answer([
        {
          ...MODEL_ROW,
          key: 'high',
          label: 'high',
          requested: true,
          cost: null,
          'cost-basis': 'unknown',
          'unpriced-executions': 3,
        },
      ])
    )

    render(
      await AiDeliveryBreakdownData({
        orgId: 'org_1',
        period: {
          ...PERIOD,
          developer: 'anthropic',
          family: 'claude-sonnet',
          model: 'claude-sonnet-5-5',
        },
        breakdown: 'effort',
      })
    )

    expect(
      screen.getByRole('navigation', { name: 'Breakdown selector' })
    ).toBeInTheDocument()
    const breadcrumb = screen.getByRole('navigation', {
      name: 'AI breakdown breadcrumb',
    })
    expect(breadcrumb).toHaveTextContent(
      'All developers›Anthropic›Claude›Claude Sonnet›claude-sonnet-5-5'
    )
    expect(screen.getByText('(requested)')).toBeInTheDocument()
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(screen.getByText('excludes 3 unpriced')).toBeInTheDocument()
  })

  it('drills developer rows to family and root family rows with children to child families', async () => {
    mocks.usageDeveloper.mockResolvedValue(
      answer([{ ...MODEL_ROW, key: 'anthropic', label: 'Anthropic' }])
    )
    const { unmount } = render(
      await AiDeliveryBreakdownData({
        orgId: 'org_1',
        period: PERIOD,
        breakdown: 'developer',
      })
    )
    expect(screen.getByRole('link', { name: 'Anthropic' })).toHaveAttribute(
      'href',
      '/reports/ai-delivery?from=100&to=200&breakdown=family&developer=anthropic'
    )
    unmount()

    mocks.usageFamilyRoot.mockResolvedValue(
      answer([{ ...MODEL_ROW, key: 'claude', label: 'Claude' }])
    )
    mocks.catalogFamilies.mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            key: 'claude',
            name: 'Claude',
            developerOrgKey: 'anthropic',
            parentKey: null,
            modelCount: 0,
            childCount: 2,
          },
        ],
        has_more: false,
      },
      error: null,
    })

    render(
      await AiDeliveryBreakdownData({
        orgId: 'org_1',
        period: { ...PERIOD, developer: 'anthropic' },
        breakdown: 'family',
      })
    )
    expect(screen.getByRole('link', { name: 'Claude' })).toHaveAttribute(
      'href',
      '/reports/ai-delivery?from=100&to=200&breakdown=family&developer=anthropic&family=claude'
    )
  })
})
