import { describe, expect, it } from 'vitest'

import {
  executionReportSchema,
  executionReportSummarySchema,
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
  it('represents a final failed report independently of execution status', () => {
    expect(executionReportSchema.parse(report)).toMatchObject({
      status: 'final',
      result: 'failed',
    })
    expect(executionReportStatusSchema.safeParse('completed').success).toBe(
      false
    )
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
})
