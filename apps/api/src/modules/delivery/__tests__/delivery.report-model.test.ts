import { describe, expect, it } from 'vitest'
import type { ExecutionReportSummaryRow } from '../delivery.report-repository.js'
import { serializeExecutionReportSummary } from '../delivery.serializers.js'

function report(resolvedModel: string | null, status: 'partial' | 'final') {
  return {
    artifactMetadata: null,
    id: 'agexrpt_1',
    tenantId: 'tenant_1',
    executionId: 'agex_1',
    sequence: 1,
    kind: 'implementation',
    status,
    result: status === 'final' ? 'completed' : null,
    title: 'Reported work',
    summary: '',
    sourceRef: null,
    artifactType: null,
    supersedesReportId: null,
    submittedAt: 10n,
    finalizedAt: status === 'final' ? 11n : null,
    createdAt: 10n,
    updatedAt: 11n,
    execution: {
      launchProvenance: resolvedModel === null ? null : { resolvedModel },
      modelKey: 'gpt-6-luna',
      rawModelIdentifier: 'gpt-6-luna',
      modelProviderKey: 'openai',
      harnessKey: 'codex',
      routeKey: null,
      role: 'worker',
      assignedIssue: null,
      run: {
        id: 'run_1',
        number: 1,
        issueId: 'issue_1',
        projectId: 'project_1',
        issue: { identifier: 'CORE-24' },
        project: { key: 'CORE' },
      },
    },
  } satisfies ExecutionReportSummaryRow
}

describe('execution report model attribution', () => {
  it.each(['partial', 'final'] as const)(
    'uses the actual launch model for %s reports',
    (status) => {
      expect(
        serializeExecutionReportSummary(report('gpt-6.1-terra', status))
      ).toMatchObject({
        modelKey: 'gpt-6.1-terra',
        rawModelIdentifier: 'gpt-6.1-terra',
        status,
      })
    }
  )

  it('retains observed model identity for runs with no resolved launch model', () => {
    expect(
      serializeExecutionReportSummary(report(null, 'final'))
    ).toMatchObject({
      modelKey: 'gpt-6-luna',
      rawModelIdentifier: 'gpt-6-luna',
    })
  })
})
