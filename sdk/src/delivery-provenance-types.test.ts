import { describe, expect, it } from 'vitest'

import {
  executionReportSchema,
  executionReportSummarySchema,
  executionSchema,
  developmentLinkSchema,
  executionReportStatusSchema,
} from './contracts.js'

const report = {
  object: 'projects.execution-report',
  id: 'agexrpt_example',
  tenantId: 'tenant_example',
  executionId: 'agex_example',
  sequence: 1,
  kind: 'implementation',
  status: 'final',
  result: 'failed',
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
  it('reads legacy executions without inventing historical acceptance actors', () => {
    const execution = executionSchema.parse({
      object: 'projects.execution',
      id: 'agex_legacy',
      tenantId: 'tenant_example',
      runId: 'run_example',
      assignedIssueId: 'issue_assigned',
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
      reportResult: null,
      accepted: true,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    })
    expect(execution).toMatchObject({
      sourceRef: null,
      assignedIssueId: 'issue_assigned',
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
      runId: 'run_example',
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
    expect(link.executionId).toBeNull()
  })

  it('represents a final failed report independently of execution status', () => {
    expect(executionReportSchema.parse(report)).toMatchObject({
      status: 'final',
      result: 'failed',
    })
    expect(executionReportStatusSchema.safeParse('completed').success).toBe(
      false
    )
  })

  it('preserves unknown historical goals', () => {
    expect(
      executionReportSchema.parse({ ...report, result: null }).result
    ).toBeNull()
  })

  it('requires a positive integral sequence', () => {
    for (const sequence of [0, -1, 1.5]) {
      expect(
        executionReportSchema.safeParse({ ...report, sequence }).success
      ).toBe(false)
    }
  })

  it('excludes report bodies from report-library summaries', () => {
    const summary = executionReportSummarySchema.parse({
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

  it('accepts recovery report kind and execution lineage/attempt fields', () => {
    const recoveryReport = executionReportSchema.parse({
      ...report,
      kind: 'recovery',
      status: 'partial',
      result: 'failed',
      sourceRef: 'server:recovery:agex_example',
    })
    expect(recoveryReport.kind).toBe('recovery')

    const exec = executionSchema.parse({
      object: 'projects.execution',
      id: 'agex_attempt2',
      tenantId: 'tenant_example',
      runId: 'run_example',
      assignedIssueId: 'issue_assigned',
      stepId: null,
      briefId: 'agbrf_1',
      parentExecutionId: 'agex_parent',
      nativeRef: 'codex:thr_abc123',
      continuationOfExecutionId: 'agex_attempt1',
      continuationNote: 'Retry after crash',
      role: 'implementer',
      harnessKey: 'codex',
      harnessVersion: null,
      routeKey: null,
      rawProfile: null,
      modelKey: null,
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      status: 'running',
      startedAt: 1700000000,
      finishedAt: null,
      exitCode: null,
      terminationReason: null,
      reportMarkdown: null,
      reportSummary: null,
      reportResult: null,
      accepted: false,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    })
    expect(exec.nativeRef).toBe('codex:thr_abc123')
    expect(exec.continuationOfExecutionId).toBe('agex_attempt1')
    expect(exec.continuationNote).toBe('Retry after crash')
  })
})
