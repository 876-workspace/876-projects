import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { executionSchema, type Execution } from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('../lib/load-execution-detail.js', () => ({
  loadExecutionDetail: mocks.load,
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
})
it('renders historical attribution, failure and parent navigation without fake evidence', async () => {
  render(
    await ExecutionDetailData({
      orgId: 'org',
      canReview: false,
      params: Promise.resolve({ executionId: 'worker' }),
      searchParams: Promise.resolve({}),
    })
  )
  expect(screen.getAllByText('Historical model')).toHaveLength(2)
  expect(screen.getByText('Quota exhausted')).toBeInTheDocument()
  expect(
    screen.getByRole('link', { name: 'Parent execution' })
  ).toHaveAttribute('href', '/runs/executions/parent')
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
