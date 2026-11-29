import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { briefSchema, executionSchema, executionReportSummarySchema } from '@876/projects/contracts'
import { RunBriefTimeline } from '@/features/delivery/components/run-brief-timeline'

vi.mock('@/features/delivery/components/promote-report.js', () => ({ PromoteReport: () => <button>Promote to Docs</button> }))

const brief = briefSchema.parse({
  object: 'projects.brief', id: 'research', tenantId: 'tenant', runId: 'run', stepId: null,
  key: 'research', kind: 'research', title: 'Research the contract', objective: null,
  bodyMarkdown: 'Find the documented contract.', status: 'completed', scopePaths: [], forbiddenPaths: [],
  recommendedCapability: 'researcher', position: 0, createdAt: 1, updatedAt: 2,
})
const execution = executionSchema.parse({
  object: 'projects.execution', id: 'execution', tenantId: 'tenant', runId: 'run', stepId: null,
  briefId: 'research', parentExecutionId: null, sourceRef: null, role: 'researcher', harnessKey: 'codex', harnessVersion: null,
  routeKey: null, modelProviderKey: null, gatewayProviderKey: null, rawProfile: null, modelKey: null,
  rawModelIdentifier: 'gpt-6.1-sol', reasoningEffort: null, rawReasoningEffort: null,
  status: 'completed', startedAt: 1, finishedAt: 2, exitCode: null, terminationReason: null,
  reportMarkdown: null, reportSummary: null, reportResult: null, accepted: false, acceptedAt: null,
  acceptedByUserId: null, acceptedByExecutionId: null, createdAt: 1, updatedAt: 2,
})
const report = executionReportSummarySchema.parse({
  object: 'projects.execution-report', id: 'report', tenantId: 'tenant', executionId: 'execution', sequence: 1,
  kind: 'research', status: 'final', result: 'completed', title: 'Contract findings', summary: 'Use pull context.',
  sourceRef: null, supersedesReportId: null, submittedAt: 2, finalizedAt: 2, createdAt: 2, updatedAt: 2,
  modelKey: null, rawModelIdentifier: 'gpt-6.1-sol', modelProviderKey: null, harnessKey: 'codex', routeKey: null,
  role: 'researcher', issueId: 'issue', issueIdentifier: 'P-1', projectId: 'project', projectKey: 'P', runId: 'run', runNumber: 1,
  verifiedSourceCount: 2, unverifiedSourceCount: 1, sourcing: 'sourced',
})

describe('Run brief timeline', () => {
  it('orders briefs and renders kind, execution attribution, reports and source counts', () => {
    render(<RunBriefTimeline briefs={[{ ...brief, id: 'implementation', title: 'Implement the contract', kind: 'implementation', position: 1 }, brief]} executions={[execution]} reports={[report]} reviews={[]} findings={[]} tasks={[]} canPromote />)
    const list = screen.getByRole('list', { name: 'Brief timeline' })
    const entries = within(list).getAllByRole('listitem')
    expect(entries[0]).toHaveTextContent('Research the contract')
    expect(entries[1]).toHaveTextContent('Implement the contract')
    expect(entries[0]).toHaveTextContent('research')
    expect(entries[0]).toHaveTextContent('Codex')
    expect(entries[0]).toHaveTextContent(/GPT.*6\.1/i)
    expect(entries[0]).toHaveTextContent('research · final · 2 verified · 1 unverified')
    expect(screen.getByRole('link', { name: 'Contract findings' })).toHaveAttribute('href', '/reports/runs/report')
    expect(screen.getByRole('button', { name: 'Promote to Docs' })).toBeInTheDocument()
  })
  it('shows unsourced reports without offering promotion to read-only viewers', () => {
    render(<RunBriefTimeline briefs={[brief]} executions={[execution]} reviews={[]} findings={[]} tasks={[]} reports={[{ ...report, sourcing: 'unsourced', verifiedSourceCount: 0, unverifiedSourceCount: 0 }]} />)
    expect(screen.getByText(/0 verified · 0 unverified · unsourced/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Promote to Docs' })).not.toBeInTheDocument()
  })
})
