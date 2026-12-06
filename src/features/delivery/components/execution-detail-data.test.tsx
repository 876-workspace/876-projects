import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { executionSchema, type Execution } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  loadTimeline: vi.fn(),
}))
vi.mock('../lib/load-execution-detail.js', () => ({
  loadExecutionDetail: mocks.load,
  loadExecutionTimelineContext: mocks.loadTimeline,
}))
vi.mock('@/features/reviews/execution-review-section', () => ({
  ExecutionReviewSection: (props: { canWrite: boolean }) => (
    <p>{props.canWrite ? 'Review writable' : 'Review read-only'}</p>
  ),
}))
const { ExecutionDetailData } = await import('./execution-detail-data.js')

function execution(id: string, overrides: Partial<Execution> = {}) {
  return executionSchema.parse({
    object: 'projects.execution',
    id,
    tenantId: 'tenant',
    runId: 'run',
    stepId: null,
    briefId: null,
    parentExecutionId: null,
    sourceRef: null,
    role: 'implementer',
    harnessKey: null,
    harnessVersion: null,
    routeKey: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    rawProfile: null,
    modelKey: null,
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    status: 'completed',
    startedAt: 100,
    finishedAt: 200,
    exitCode: null,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportResult: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 100,
    updatedAt: 200,
    ...overrides,
  })
}

const list = (data: unknown[] = []) => ({
  data: { data, has_more: false },
  error: null,
})
const unavailable = {
  data: null,
  error: { code: 'projects/not-found', message: 'Unavailable' },
}

beforeEach(() => {
  mocks.load.mockResolvedValue({
    data: {
      execution: execution('worker', {
        rawModelIdentifier: 'Historical model',
        parentExecutionId: 'parent',
        exitCode: 7,
        terminationReason: 'Quota exhausted',
      }),
      run: unavailable,
      issue: unavailable,
      executions: list(),
      reports: list(),
      checks: list(),
      step: null,
      brief: null,
      development: unavailable,
    },
    error: null,
  })
  mocks.loadTimeline.mockResolvedValue({
    runtimeTimeline: unavailable,
    taskRollups: { data: [], error: null },
    steps: list(),
    tasks: list(),
    briefs: list(),
    decisions: list(),
    usageSummary: { data: null, error: null },
  })
})

it('renders historical attribution, timeline, failure and parent navigation without fake evidence', async () => {
  render(
    await ExecutionDetailData({
      orgId: 'org',
      canReview: false,
      params: Promise.resolve({ executionId: 'worker' }),
      searchParams: Promise.resolve({}),
    })
  )
  expect(
    screen.getByRole('heading', { name: /Implementer · Historical model/i })
  ).toBeInTheDocument()
  expect(screen.getAllByText('Historical model').length).toBeGreaterThanOrEqual(
    2
  )
  expect(screen.getAllByText('Quota exhausted').length).toBeGreaterThanOrEqual(
    1
  )
  expect(
    screen.getByRole('link', { name: 'Parent execution' })
  ).toHaveAttribute('href', '/runs/executions/parent')
  expect(screen.getByRole('link', { name: 'Runs' })).toHaveAttribute(
    'href',
    '/runs'
  )
  expect(
    screen.getByRole('table', { name: 'Agent timeline' })
  ).toBeInTheDocument()
  expect(screen.getByText('No token usage recorded yet.')).toBeInTheDocument()
  expect(screen.queryByText(/context window/i)).not.toBeInTheDocument()
  expect(screen.getByText('No reports on this page.')).toBeInTheDocument()
  expect(screen.getByText('No brief assigned.')).toBeInTheDocument()
  expect(screen.getByText('Review read-only')).toBeInTheDocument()
})

it('renders a primary error without a misleading execution summary', async () => {
  mocks.load.mockResolvedValue(unavailable)
  render(
    await ExecutionDetailData({
      orgId: 'org',
      canReview: false,
      params: Promise.resolve({ executionId: 'missing' }),
      searchParams: Promise.resolve({}),
    })
  )
  expect(screen.getByText('Execution could not be loaded')).toBeInTheDocument()
  expect(screen.queryByText('Report history')).not.toBeInTheDocument()
})

it('shows Requested high, ran medium when requested and effective efforts differ and shows from model name tooltip', async () => {
  mocks.load.mockResolvedValue({
    data: {
      execution: execution('worker-effort', {
        canonicalModelKey: 'claude-sonnet-5-5',
        modelKey: 'claude-sonnet-5-5',
        rawModelIdentifier: 'claude-sonnet-5-5-medium',
        reasoningCanonical: 'medium',
        reasoningEffort: 'medium',
        launchProvenance: {
          requestedEffort: 'high',
          resolvedEffort: 'medium',
        },
        runtimeConfiguration: {
          model: {
            modelKey: 'claude-sonnet-5-5',
            rawIdentifier: 'claude-sonnet-5-5-medium',
          },
          harness: { harnessKey: 'claude-code', version: null },
          route: { routeKey: 'native', rawProfile: null },
          options: [
            {
              semanticKey: 'reasoning.effort',
              effectiveValue: 'medium',
              source: 'model-identifier',
              reportedBy: 'projects',
            },
          ],
        },
      }),
      run: unavailable,
      issue: unavailable,
      executions: list(),
      reports: list(),
      checks: list(),
      step: null,
      brief: null,
      development: unavailable,
    },
    error: null,
  })

  render(
    await ExecutionDetailData({
      orgId: 'org',
      canReview: false,
      params: Promise.resolve({ executionId: 'worker-effort' }),
      searchParams: Promise.resolve({}),
    })
  )

  const effortLabel = screen.getByText('Requested high, ran medium')
  expect(effortLabel).toBeInTheDocument()
  fireEvent.focus(effortLabel)
  expect(await screen.findByText('from model name')).toBeInTheDocument()
})
