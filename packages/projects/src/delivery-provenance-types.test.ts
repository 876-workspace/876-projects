import { describe, expect, it } from 'vitest'

import {
  activeExecutionSummarySchema,
  agentExecutionReportSchema,
  agentExecutionReportSummarySchema,
  agentExecutionSchema,
  developmentLinkSchema,
  executionReportStatusSchema,
} from './contracts'

const report = {
  object: 'projects.agent-execution-report',
  id: 'agexrpt_example',
  tenantId: 'tenant_example',
  executionId: 'agex_example',
  sequence: 1,
  kind: 'implementation',
  status: 'final',
  outcome: 'failed',
  title: 'Implementation could not be completed',
  summary: 'Verification found a blocking defect.',
  bodyMarkdown: '## Result\nVerification failed.',
  sourceRef: null,
  supersedesReportId: null,
  submittedAt: 1700000000,
  finalizedAt: 1700000000,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

describe('delivery provenance contracts', () => {
  it('carries delegation depth on live execution summaries', () => {
    const summary = {
      id: 'agex_child',
      parentExecutionId: 'agex_root',
      delegationDepth: 2,
      role: 'implementer',
      status: 'running',
      modelKey: null,
      rawModelIdentifier: null,
      harnessKey: 'codex-cli',
      routeKey: null,
      startedAt: 900,
      lastActivityAt: 970,
      reportStatus: null,
    }
    expect(activeExecutionSummarySchema.parse(summary)).toMatchObject({
      parentExecutionId: 'agex_root',
      delegationDepth: 2,
    })
    const { delegationDepth: _omitted, ...legacy } = summary
    expect(
      activeExecutionSummarySchema.parse(legacy).delegationDepth
    ).toBeNull()
  })
  it('reads legacy executions without inventing historical acceptance actors', () => {
    const execution = agentExecutionSchema.parse({
      object: 'projects.agent-execution',
      id: 'agex_legacy',
      tenantId: 'tenant_example',
      runId: 'run_example',
      stepId: null,
      briefId: null,
      parentExecutionId: null,
      role: 'implementer',
      harnessKey: 'retired-harness',
      harnessVersion: null,
      routeKey: 'retired-route',
      rawProfile: null,
      modelKey: 'retired-model',
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      status: 'completed',
      startedAt: null,
      finishedAt: null,
      exitCode: null,
      terminationReason: null,
      reportMarkdown: 'Historical report',
      reportSummary: null,
      reportOutcome: null,
      accepted: true,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    })
    expect(execution).toMatchObject({
      sourceRef: null,
      modelProviderKey: null,
      gatewayProviderKey: null,
      acceptedAt: null,
      acceptedByUserId: null,
      acceptedByExecutionId: null,
      modelKey: 'retired-model',
      harnessKey: 'retired-harness',
      routeKey: 'retired-route',
    })
  })

  it('reads existing run-level development links without fabricating a worker', () => {
    const link = developmentLinkSchema.parse({
      object: 'development-link',
      id: 'devlink_legacy',
      tenantId: 'tenant_example',
      workItemId: 'issue_example',
      implementationRunId: 'run_example',
      repositoryId: null,
      kind: 'branch',
      url: 'https://github.com/example/project/tree/feature/example',
      label: null,
      externalId: null,
      state: null,
      metadata: null,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    })
    expect(link.agentExecutionId).toBeNull()
  })

  it('represents a final failed report independently of execution status', () => {
    expect(agentExecutionReportSchema.parse(report)).toMatchObject({
      status: 'final',
      outcome: 'failed',
    })
    expect(executionReportStatusSchema.safeParse('completed').success).toBe(
      false
    )
  })

  it('preserves unknown historical outcomes', () => {
    expect(
      agentExecutionReportSchema.parse({ ...report, outcome: null }).outcome
    ).toBeNull()
  })

  it('requires a positive integral sequence', () => {
    for (const sequence of [0, -1, 1.5]) {
      expect(
        agentExecutionReportSchema.safeParse({ ...report, sequence }).success
      ).toBe(false)
    }
  })

  it('excludes report bodies from report-library summaries', () => {
    const summary = agentExecutionReportSummarySchema.parse({
      ...report,
      modelKey: null,
      rawModelIdentifier: 'historical-model',
      modelProviderKey: null,
      harnessKey: null,
      routeKey: null,
      role: 'implementer',
      issueId: 'issue_example',
      issueIdentifier: 'PROJ-288',
      projectId: 'project_example',
      projectKey: 'PROJ',
      runId: 'run_example',
      runNumber: 1,
    })
    expect(summary).not.toHaveProperty('bodyMarkdown')
    expect(summary.rawModelIdentifier).toBe('historical-model')
  })
})
