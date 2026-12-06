import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import {
  executionSchema,
  executionReportSchema,
  verificationSchema,
  type Execution,
} from '@876/projects/contracts'
import { buildExecutionTree } from './execution-tree.js'
import { resolveExecutionAttribution } from './execution-attribution.js'
import { ExecutionTree } from '../components/execution-tree.js'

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
function report(sequence: number) {
  return executionReportSchema.parse({
    object: 'projects.execution-report',
    id: `report-${sequence}`,
    tenantId: 'tenant',
    executionId: 'b',
    sequence,
    kind: 'implementation',
    status: sequence === 2 ? 'final' : 'partial',
    result: 'completed',
    title: 'Report',
    summary: '',
    bodyMarkdown: '',
    sourceRef: null,
    supersedesReportId: null,
    submittedAt: 200,
    finalizedAt: 200,
    createdAt: 200,
    updatedAt: 200,
  })
}

describe('shared Delivery presentation', () => {
  it('builds deterministic nested delegation and multiple roots without mutating input', () => {
    const rows = [
      execution('d', { parentExecutionId: 'b' }),
      execution('c'),
      execution('b', { parentExecutionId: 'a' }),
      execution('a', { role: 'orchestrator' }),
    ]
    const roots = buildExecutionTree(rows, [], [])
    expect(roots.map((n) => n.execution.id)).toEqual(['a', 'c'])
    expect(roots[0]?.children[0]?.children[0]?.execution.id).toBe('d')
    expect(rows[0]?.id).toBe('d')
  })
  it('keeps missing parents, cross-run parents and cyclic historical data inspectable', () => {
    const roots = buildExecutionTree(
      [
        execution('a', { parentExecutionId: 'b' }),
        execution('b', { parentExecutionId: 'a' }),
        execution('c', { parentExecutionId: 'missing' }),
        execution('d', { parentExecutionId: 'a', runId: 'other' }),
      ],
      [],
      []
    )
    expect(roots.map((n) => n.execution.id)).toEqual(['a', 'c', 'd'])
    expect(roots[0]?.children[0]?.execution.id).toBe('b')
  })
  it('derives retries only for shared briefs and selects latest report and scoped checks', () => {
    const check = verificationSchema.parse({
      object: 'projects.verification',
      id: 'check',
      tenantId: 'tenant',
      runId: 'run',
      stepId: null,
      briefId: null,
      executionId: 'b',
      name: 'Tests',
      kind: 'unit-test',
      level: 'worker',
      status: 'failed',
      command: '',
      summary: '',
      testCount: null,
      failureCount: null,
      durationMs: null,
      externalUrl: null,
      verifiedAt: null,
      createdAt: 200,
      updatedAt: 200,
    })
    const roots = buildExecutionTree(
      [
        execution('b', { briefId: 'brief' }),
        execution('a', { briefId: 'brief', status: 'failed' }),
        execution('c'),
      ],
      [report(2), report(1)],
      [check]
    )
    expect(roots.map((n) => n.attempt)).toEqual([1, 2, 1])
    expect(roots[1]?.latestReport?.sequence).toBe(2)
    expect(roots[1]?.verification).toEqual({ passed: 0, failed: 1, pending: 0 })
  })
  it('resolves friendly catalog labels while preserving historical provider snapshots', () => {
    const result = resolveExecutionAttribution(
      execution('a', {
        modelKey: 'gpt-6-sol',
        modelProviderKey: 'historical',
        harnessKey: 'codex-cli',
        routeKey: 'openrouter',
      }),
      {
        routes: [
          {
            key: 'openrouter',
            name: 'OpenRouter',
            gatewayProviderKey: 'openrouter',
          },
        ],
      }
    )
    expect(result.model.name).toBe('GPT 6 Sol')
    expect(
      resolveExecutionAttribution(
        execution('variant', {
          modelKey: 'gpt-6-luna',
          rawModelIdentifier: 'GPT-6.1 Luna',
          reasoningEffort: 'medium',
          rawReasoningEffort: 'low',
        })
      )
    ).toMatchObject({
      model: { name: 'GPT 6.1 Luna' },
      reasoningEffort: 'low',
    })
    expect(
      resolveExecutionAttribution(
        execution('catalog-variant', {
          modelKey: 'gpt-6-luna',
          rawModelIdentifier: 'GPT-6',
          reasoningEffort: 'low',
        })
      )
    ).toMatchObject({
      model: { name: 'GPT 6' },
      reasoningEffort: 'low',
    })
    expect(result.model.providerKey).toBe('historical')
    expect(result.harness.name).toBe('Codex')
    expect(result.route.gatewayProviderKey).toBe('openrouter')
  })
  it('renders historical unknown identities using raw identifiers then stored keys', () => {
    const result = resolveExecutionAttribution(
      execution('a', {
        modelKey: 'removed',
        rawModelIdentifier: 'Raw model',
        harnessKey: 'old-harness',
        routeKey: 'old-route',
      })
    )
    expect(result.model.name).toBe('Raw model')
    expect(result.harness.name).toBe('Old Harness')
    expect(result.route.name).toBe('old-route')
    expect(resolveExecutionAttribution(execution('b')).model.name).toBe(
      'Unknown model'
    )
  })
  it('exposes expandable delegates, textual status and provenance links', () => {
    render(
      <ExecutionTree
        executions={[
          execution('a', { role: 'orchestrator', rawModelIdentifier: 'Root' }),
          execution('b', {
            parentExecutionId: 'a',
            rawModelIdentifier: 'Worker',
          }),
        ]}
        reports={[report(2)]}
        checks={[]}
        now={300}
      />
    )
    const summary = screen.getByText('1 delegated execution')
    const details = summary.closest('details')!
    expect(details.open).toBe(true)
    fireEvent.click(summary)
    expect(details.open).toBe(false)
    expect(screen.getByText('Worker')).toBeInTheDocument()
    expect(screen.getByText('final report #2')).toHaveAttribute(
      'href',
      '/reports/runs/report-2'
    )
    expect(screen.getAllByText('completed')).toHaveLength(2)
  })
  it('shows an explicit empty state', () => {
    render(<ExecutionTree executions={[]} reports={[]} checks={[]} now={300} />)
    expect(
      screen.getByText('No agent executions recorded.')
    ).toBeInTheDocument()
  })
})
