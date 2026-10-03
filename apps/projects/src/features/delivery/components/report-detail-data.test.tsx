import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  agentExecutionSchema,
  type AgentExecution,
} from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('../lib/load-report-detail', () => ({ loadReportDetail: mocks.load }))
const { ReportDetailData } = await import('./report-detail-data')
function execution(id: string, overrides: Partial<AgentExecution> = {}) {
  return agentExecutionSchema.parse({
    object: 'projects.agent-execution',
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
    reportOutcome: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 100,
    updatedAt: 200,
    ...overrides,
  })
}

it('preserves partial/final history and renders one Markdown body with provenance', async () => {
  const versions = [
    {
      id: 'final',
      sequence: 3,
      title: 'Final report',
      status: 'final',
      outcome: 'failed',
    },
    {
      id: 'partial',
      sequence: 1,
      title: 'Progress',
      status: 'partial',
      outcome: 'partial',
    },
  ]
  mocks.load.mockResolvedValue({
    data: {
      report: {
        ...versions[0],
        kind: 'implementation',
        bodyMarkdown: '## Actual result\n\n**Failure** is preserved.',
        summary: '',
        submittedAt: 100,
        finalizedAt: 200,
        supersedesReportId: 'previous',
      },
      context: {
        data: {
          execution: execution('worker', {
            parentExecutionId: 'root',
            stepId: 'step',
          }),
          issue: { data: { identifier: 'PROJ-1' }, error: null },
          reports: { data: { data: versions, has_more: true }, error: null },
        },
        error: null,
      },
      project: null,
    },
    error: null,
  })
  render(
    await ReportDetailData({
      orgId: 'org',
      params: Promise.resolve({ reportId: 'final' }),
      searchParams: Promise.resolve({}),
    })
  )
  expect(
    screen.getByRole('heading', { name: 'Actual result' })
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '#1 Progress' })).toHaveAttribute(
    'href',
    '/reports/delivery/partial'
  )
  expect(screen.getByText(/Latest report/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'previous report' })).toHaveAttribute(
    'href',
    '/reports/delivery/previous'
  )
  expect(
    screen.getByRole('link', { name: 'Parent orchestrator' })
  ).toHaveAttribute('href', '/delivery/executions/root')
  expect(screen.getByRole('link', { name: 'Older reports' })).toHaveAttribute(
    'href',
    '/reports/delivery/final?reportCursor=partial'
  )
})
it('shows a primary failure without an empty success document', async () => {
  mocks.load.mockResolvedValue({
    data: null,
    error: { code: 'projects/not-found', message: 'Unavailable' },
  })
  render(
    await ReportDetailData({
      orgId: 'org',
      params: Promise.resolve({ reportId: 'missing' }),
      searchParams: Promise.resolve({}),
    })
  )
  expect(
    screen.getByText('Delivery report could not be loaded')
  ).toBeInTheDocument()
  expect(screen.queryByText('Report history')).not.toBeInTheDocument()
})
