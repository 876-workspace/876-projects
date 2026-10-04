import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  agentExecutionSchema,
  implementationBriefSchema,
  verificationCheckSchema,
  type AgentExecutionReportSummary,
} from '@876/projects/contracts'
import { agentExecutionReportSchema, wikiPageSchema } from '@876/projects'
import { buildBriefLanes, preferredReport } from '../lib/brief-lanes'
import { DeliveryBriefList } from './delivery-brief-list'
import { DeliveryArtifactStrip } from './delivery-artifact-strip'
import { repositoryBranchUrl } from './delivery-development-bar'

const mocks = vi.hoisted(() => ({ report: vi.fn(), wiki: vi.fn() }))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { report: mocks.report },
}))
vi.mock('@/lib/client/collaboration', () => ({
  wikiClient: { retrieve: mocks.wiki },
}))
const brief = implementationBriefSchema.parse({
  object: 'projects.implementation-brief',
  id: 'brief',
  tenantId: 'tenant',
  runId: 'run',
  stepId: null,
  key: 'workspace',
  title: 'Build workspace shell',
  bodyMarkdown: '# Brief objective',
  status: 'ready',
  scopePaths: ['packages/projects-ui'],
  forbiddenPaths: ['apps/api'],
  recommendedCapability: null,
  position: 0,
  createdAt: 100,
  updatedAt: 100,
})
function execution(id: string, createdAt: number) {
  return agentExecutionSchema.parse({
    object: 'projects.agent-execution',
    id,
    tenantId: 'tenant',
    runId: 'run',
    stepId: null,
    briefId: 'brief',
    parentExecutionId: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: '1.0',
    routeKey: 'native',
    rawProfile: null,
    modelKey: null,
    rawModelIdentifier: 'test-model',
    reasoningEffort: 'high',
    rawReasoningEffort: null,
    status: 'completed',
    startedAt: 100,
    finishedAt: 120,
    exitCode: 0,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportOutcome: null,
    accepted: false,
    createdAt,
    updatedAt: createdAt,
  })
}
function report(
  id: string,
  executionId: string,
  sequence: number,
  status: AgentExecutionReportSummary['status'] = 'final'
): AgentExecutionReportSummary {
  return {
    ...agentExecutionReportSchema.parse({
      object: 'projects.agent-execution-report',
      id,
      tenantId: 'tenant',
      executionId,
      sequence,
      kind: 'implementation',
      status,
      outcome: 'completed',
      title: `Report ${id}`,
      summary: `Summary ${id}`,
      bodyMarkdown: `# Result ${id}`,
      sourceRef: null,
      supersedesReportId: null,
      submittedAt: 100,
      finalizedAt: 100,
      createdAt: 100,
      updatedAt: 100,
    }),
    modelKey: null,
    rawModelIdentifier: 'test-model',
    modelProviderKey: null,
    harnessKey: 'codex-cli',
    routeKey: 'native',
    role: 'implementer',
    issueId: 'issue',
    issueIdentifier: 'PROJ-1',
    projectId: 'project',
    projectKey: 'PROJ',
    runId: 'run',
    runNumber: 1,
  }
}
const first = execution('first', 100)
const retry = execution('retry', 200)
const firstReport = report('first-report', 'first', 1)
const retryReport = report('retry-report', 'retry', 1)
const check = verificationCheckSchema.parse({
  object: 'projects.verification-check',
  id: 'check',
  tenantId: 'tenant',
  runId: 'run',
  stepId: null,
  briefId: 'brief',
  executionId: 'retry',
  name: 'Typecheck',
  kind: 'typecheck',
  level: 'worker',
  command: 'pnpm typecheck',
  status: 'passed',
  summary: 'Passed',
  testCount: null,
  failureCount: null,
  durationMs: null,
  externalUrl: null,
  verifiedAt: 200,
  createdAt: 200,
  updatedAt: 200,
})
beforeEach(() => {
  vi.clearAllMocks()
  mocks.report.mockImplementation(async (id) => ({
    data: {
      ...report(id, id === 'first-report' ? 'first' : 'retry', 1),
      bodyMarkdown: `# Result ${id}`,
    },
    error: null,
  }))
})
describe('brief execution report pairing', () => {
  it('retains queued briefs and all retries with their own reports and checks', () => {
    const lanes = buildBriefLanes(
      [brief],
      [retry, first],
      [retryReport, firstReport],
      [check]
    )
    expect(
      lanes[0].executions.map((item) => [
        item.execution.id,
        item.latestReport?.id,
        item.checks.length,
      ])
    ).toEqual([
      ['first', 'first-report', 0],
      ['retry', 'retry-report', 1],
    ])
    expect(buildBriefLanes([brief], [], [], [])[0].executions).toEqual([])
    expect(
      buildBriefLanes([brief], [first], [], [])[0].executions[0].latestReport
    ).toBeNull()
  })
  it('prefers a current final over partials, retains superseded history, and preserves final failures', () => {
    const final = { ...firstReport, outcome: 'failed' as const }
    const partial = report('partial', 'first', 3, 'partial')
    const superseded = report('old', 'first', 4, 'superseded')
    expect(preferredReport([superseded, partial, final])).toEqual(final)
    expect(preferredReport([partial, superseded])).toEqual(partial)
    expect(preferredReport([superseded])).toEqual(superseded)
  })
  it('loads only the selected report on expansion and switches report with retry selection', async () => {
    render(
      <DeliveryBriefList
        lanes={buildBriefLanes(
          [brief],
          [first, retry],
          [firstReport, retryReport],
          [check]
        )}
      />
    )
    expect(mocks.report).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: /Build workspace shell/ })
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Result retry-report',
        level: 4,
      })
    ).toBeInTheDocument()
    expect(screen.getByText('Reasoning: high')).toBeInTheDocument()
    expect(screen.getByText('Codex CLI 1.0')).toBeInTheDocument()
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Execution attempt' }),
      { target: { value: '0' } }
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Result first-report',
        level: 4,
      })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Result retry-report' })
    ).not.toBeInTheDocument()
    expect(mocks.report.mock.calls.map((call) => call[0])).toEqual([
      'retry-report',
      'first-report',
    ])
  })
  it('shows a nondispatched brief without a fictitious execution or report', () => {
    render(<DeliveryBriefList lanes={buildBriefLanes([brief], [], [], [])} />)
    fireEvent.click(
      screen.getByRole('button', { name: /Build workspace shell/ })
    )
    expect(screen.getByText('Brief not dispatched.')).toBeInTheDocument()
    expect(screen.getByText('Author not recorded')).toBeInTheDocument()
    expect(mocks.report).not.toHaveBeenCalled()
  })
})
describe('Wiki artifact reader', () => {
  const page = wikiPageSchema.parse({
    object: 'projects.wiki-page',
    id: 'page',
    tenantId: 'tenant',
    projectId: 'project',
    slug: 'plan',
    title: 'Implementation plan',
    body: '# Canonical plan',
    parentPageId: null,
    issueId: 'issue',
    implementationRunId: 'run',
    kind: 'implementation-plan',
    revisionCount: 2,
    createdAt: 100,
    updatedAt: 200,
  })
  it('loads canonical Markdown only after artifact selection and collapses inline', async () => {
    mocks.wiki.mockResolvedValue({ data: page, error: null })
    render(<DeliveryArtifactStrip pages={[page]} runId="run" />)
    expect(mocks.wiki).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Implementation plan/ }))
    expect(
      await screen.findByRole('heading', { name: 'Canonical plan', level: 4 })
    ).toBeInTheDocument()
    expect(screen.getByText('Author not recorded')).toBeInTheDocument()
    expect(mocks.wiki).toHaveBeenCalledWith(
      'project',
      'page',
      expect.any(AbortSignal)
    )
    fireEvent.click(screen.getByRole('button', { name: 'Collapse document' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Canonical plan' })
      ).not.toBeInTheDocument()
    )
  })
  it('shows missing plans and scoped read errors', async () => {
    const { rerender } = render(
      <DeliveryArtifactStrip pages={[]} runId="run" />
    )
    expect(
      screen.getByText('No implementation plan recorded.')
    ).toBeInTheDocument()
    mocks.wiki.mockResolvedValue({
      data: null,
      error: { code: 'projects/wiki-page-not-found', message: 'Unavailable' },
    })
    rerender(<DeliveryArtifactStrip pages={[page]} runId="run" />)
    fireEvent.click(screen.getByRole('button', { name: /Implementation plan/ }))
    expect(await screen.findByText('Document unavailable')).toBeInTheDocument()
  })
})
describe('repository identity', () => {
  const repository = {
    object: 'projects.repository' as const,
    id: 'repo',
    tenantId: 'tenant',
    name: '876-workspace/876',
    url: 'https://github.com/876-workspace/876',
    providerKey: 'github',
    defaultBranch: 'main',
    createdAt: 100,
    updatedAt: 100,
  }
  it('builds branches only from validated GitHub repositories and encodes branch names', () => {
    expect(repositoryBranchUrl(repository, 'feature/workspace')).toBe(
      'https://github.com/876-workspace/876/tree/feature%2Fworkspace'
    )
    expect(
      repositoryBranchUrl({ ...repository, providerKey: 'gitlab' }, 'main')
    ).toBeNull()
    expect(
      repositoryBranchUrl(
        { ...repository, url: 'https://example.com/876-workspace/876' },
        'main'
      )
    ).toBeNull()
    expect(
      repositoryBranchUrl({ ...repository, url: 'javascript:alert(1)' }, 'main')
    ).toBeNull()
  })
})
