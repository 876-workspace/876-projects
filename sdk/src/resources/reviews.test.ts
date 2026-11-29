import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — reviews', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('submit POSTs execution review with findings and sends actor headers', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        review: {
          id: 'exrev_1',
          tenantId: 'prjten_1',
          executionId: 'agex_1',
          sourceReportId: null,
          reviewerUserId: 'usr_1',
          reviewerExecutionId: 'agex_reviewer',
          verdict: 'changes_requested',
          summaryMarkdown: 'Need tests',
          reviewedRevision: 'rev_1',
          reviewedCriteria: ['criterion 1'],
          verificationIds: ['ver_1'],
          briefContentHash: null,
          provenance: 'manual',
          sourceRef: 'ref_1',
          createdAt: 1700000000,
        },
        findings: [
          {
            id: 'rfind_1',
            tenantId: 'prjten_1',
            reviewId: 'exrev_1',
            executionId: 'agex_1',
            briefId: 'impbrf_1',
            position: 0,
            label: 'F01',
            title: 'Missing unit test',
            descriptionMarkdown: 'Please add a test',
            category: 'missing-test',
            severity: 'minor',
            status: 'open',
            cause: 'unknown',
            attribution: 'unknown',
            evidence: [],
            criterionId: null,
            provenance: 'manual',
            escaped: false,
            linkedIssueId: null,
            dismissReason: null,
            createdAt: 1700000000,
            updatedAt: 1700000000,
          },
        ],
      })
    )

    const result = await client.reviews.submit(
      'org_1',
      {
        execution: 'agex_1',
        verdict: 'changes_requested',
        summary: 'Need tests',
        criteria: ['criterion 1'],
        verificationIds: ['ver_1'],
        findings: [
          {
            title: 'Missing unit test',
            description: 'Please add a test',
            category: 'missing-test',
            severity: 'minor',
            cause: 'unknown',
            attribution: 'unknown',
            evidence: [],
          },
        ],
      },
      {
        actorUserId: 'usr_1',
        actorExecutionId: 'agex_reviewer',
      }
    )

    expect(result.error).toBeNull()
    expect(result.data?.review.id).toBe('exrev_1')
    expect(result.data?.findings).toHaveLength(1)
    expect(result.data?.findings[0].title).toBe('Missing unit test')

    const [calledUrl, calledInit] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/reviews'
    )
    expect(calledInit?.method).toBe('POST')
    const headers = (calledInit?.headers ?? {}) as Record<string, string>
    expect(headers['x-actor-user-id']).toBe('usr_1')
    expect(headers['x-actor-execution-id']).toBe('agex_reviewer')
  })

  it('list GETs reviews for execution', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse([
        {
          id: 'exrev_1',
          tenantId: 'prjten_1',
          executionId: 'agex_1',
          sourceReportId: null,
          reviewerUserId: null,
          reviewerExecutionId: null,
          verdict: 'accepted',
          summaryMarkdown: 'LGTM',
          reviewedRevision: null,
          reviewedCriteria: [],
          verificationIds: [],
          briefContentHash: null,
          provenance: 'manual',
          sourceRef: null,
          createdAt: 1700000000,
        },
      ])
    )

    const result = await client.reviews.list('org_1', { execution: 'agex_1' })
    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(1)
    expect(result.data?.[0].verdict).toBe('accepted')

    const [calledUrl] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/reviews?execution=agex_1'
    )
  })

  it('findings.list GETs findings with filters', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse([
        {
          id: 'rfind_1',
          tenantId: 'prjten_1',
          reviewId: 'exrev_1',
          executionId: 'agex_1',
          briefId: 'impbrf_1',
          position: 0,
          label: 'F01',
          title: 'Bug',
          descriptionMarkdown: '',
          category: 'regression',
          severity: 'major',
          status: 'open',
          cause: 'implementation',
          attribution: 'confirmed',
          evidence: [],
          criterionId: null,
          provenance: 'manual',
          escaped: false,
          linkedIssueId: null,
          dismissReason: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
        },
      ])
    )

    const result = await client.reviews.findings.list('org_1', {
      execution: 'agex_1',
      severity: 'major',
      run: 'run_1',
      model: 'gpt-x',
      correction: 'itask_1',
    })
    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(1)
    expect(result.data?.[0].id).toBe('rfind_1')

    const [calledUrl] = fetch.mock.calls[0]
    expect(String(calledUrl)).toContain('execution=agex_1')
    expect(String(calledUrl)).toContain('severity=major')
    expect(String(calledUrl)).toContain('run=run_1')
    expect(String(calledUrl)).toContain('model=gpt-x')
    expect(String(calledUrl)).toContain('correction=itask_1')
  })

  it('findings.retrieve GETs finding by ID', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        id: 'rfind_1',
        tenantId: 'prjten_1',
        reviewId: 'exrev_1',
        executionId: 'agex_1',
        briefId: null,
        position: 0,
        label: 'F01',
        title: 'Bug',
        descriptionMarkdown: '',
        category: 'regression',
        severity: 'major',
        status: 'open',
        cause: 'unknown',
        attribution: 'unknown',
        evidence: [],
        criterionId: null,
        provenance: 'manual',
        escaped: false,
        linkedIssueId: null,
        dismissReason: null,
        createdAt: 1700000000,
        updatedAt: 1700000000,
      })
    )

    const result = await client.reviews.findings.retrieve('org_1', 'rfind_1')
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('rfind_1')

    const [calledUrl] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/review-findings/rfind_1'
    )
  })

  it('findings.update PATCHes finding status and sends actor headers', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        id: 'rfind_1',
        tenantId: 'prjten_1',
        reviewId: 'exrev_1',
        executionId: 'agex_1',
        briefId: 'impbrf_1',
        position: 0,
        label: 'F01',
        title: 'Bug',
        descriptionMarkdown: '',
        category: 'regression',
        severity: 'major',
        status: 'addressed',
        cause: 'unknown',
        attribution: 'unknown',
        evidence: [],
        criterionId: null,
        provenance: 'manual',
        escaped: false,
        linkedIssueId: null,
        dismissReason: null,
        createdAt: 1700000000,
        updatedAt: 1700000010,
        remediations: [
          {
            id: 'frem_1',
            tenantId: 'prjten_1',
            findingId: 'rfind_1',
            correctionTaskId: 'itask_1',
            executionId: 'agex_2',
            verificationId: null,
            outcome: 'addressed',
            noteMarkdown: 'Fixed in commit',
            createdAt: 1700000010,
          },
        ],
      })
    )

    const result = await client.reviews.findings.update(
      'org_1',
      'rfind_1',
      {
        status: 'addressed',
        executionId: 'agex_2',
        correctionTaskId: 'itask_1',
        note: 'Fixed in commit',
      },
      { actorExecutionId: 'agex_2' }
    )
    expect(result.error).toBeNull()
    expect(result.data?.status).toBe('addressed')
    expect(result.data?.remediations).toHaveLength(1)

    const [calledUrl, calledInit] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/review-findings/rfind_1'
    )
    expect(calledInit?.method).toBe('PATCH')
  })

  it('corrections.create POSTs correction and returns task and remediations', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        task: {
          object: 'projects.run-task',
          id: 'itask_1',
          tenantId: 'prjten_1',
          projectId: 'prj_1',
          issueId: 'iss_1',
          planId: null,
          goalKey: null,
          parentTaskId: null,
          key: null,
          title: 'Fix findings',
          description: 'Fix F1',
          content: null,
          activeForm: null,
          taskClass: 'correction',
          status: 'pending',
          position: 0,
          label: 'F01',
          priority: 'none',
          origin: 'projects',
          revision: 1,
          sourceRef: null,
          createdByUserId: null,
          createdByExecutionId: 'agex_orch',
          assignedExecutionId: null,
          blockingReason: null,
          startedAt: null,
          completedAt: null,
          canceledAt: null,
          runAttempt: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
        },
        remediations: [
          {
            id: 'frem_1',
            tenantId: 'prjten_1',
            findingId: 'rfind_1',
            correctionTaskId: 'itask_1',
            executionId: null,
            verificationId: null,
            outcome: 'attempted',
            noteMarkdown: null,
            createdAt: 1700000000,
          },
        ],
      })
    )

    const result = await client.reviews.corrections.create(
      'org_1',
      {
        issueId: 'iss_1',
        title: 'Fix findings',
        description: 'Fix F1',
        findingIds: ['rfind_1'],
      },
      { actorExecutionId: 'agex_orch' }
    )
    expect(result.error).toBeNull()
    expect(result.data?.task.taskClass).toBe('correction')
    expect(result.data?.remediations).toHaveLength(1)

    const [calledUrl, calledInit] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/corrections'
    )
    expect(calledInit?.method).toBe('POST')
  })

  it('reports.work GETs report work classification', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        work: 'corrective',
        executionId: 'agex_2',
        role: 'implementer',
        model: {
          modelKey: 'claude-sonnet-4-5',
          harnessKey: 'claude-code',
          reasoningEffort: 'high',
        },
        correctionTaskId: 'itask_1',
        findingIds: ['rfind_1'],
        sourceExecutionIds: ['agex_1'],
        briefId: 'impbrf_1',
      })
    )

    const result = await client.reviews.reports.work('org_1', 'agexrpt_1')
    expect(result.error).toBeNull()
    expect(result.data?.work).toBe('corrective')
    expect(result.data?.correctionTaskId).toBe('itask_1')
    expect(result.data?.sourceExecutionIds).toEqual(['agex_1'])

    const [calledUrl, calledInit] = fetch.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'http://projects.test/v1/organizations/org_1/reports/agexrpt_1/work'
    )
    expect(calledInit?.method).toBe('GET')
  })
})
