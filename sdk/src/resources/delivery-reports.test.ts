import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { create876ProjectsClient } from '../client.js'

const sampleReport = {
  object: 'projects.execution-report' as const,
  id: 'agexrpt_1',
  tenantId: 'ten_1',
  executionId: 'agex_1',
  sequence: 1,
  kind: 'implementation' as const,
  status: 'final' as const,
  result: 'completed' as const,
  title: 'Variant inventory implementation',
  summary: 'Implemented inventory tracking and tests.',
  bodyMarkdown: '## Completed\n- API contracts',
  sourceRef: null,
  supersedesReportId: null,
  submittedAt: 1700000000,
  finalizedAt: 1700000000,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

const sampleSummary = {
  ...sampleReport,
  bodyMarkdown: undefined,
  modelKey: 'muse-spark-1.3',
  rawModelIdentifier: null,
  modelProviderKey: 'meta',
  harnessKey: 'codex-cli',
  routeKey: 'muse',
  role: 'implementer' as const,
  issueId: 'iss_1',
  issueIdentifier: 'SHOP-72',
  projectId: 'prj_1',
  projectKey: 'SHOP',
  runId: 'imprun_1',
  runNumber: 2,
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — delivery reports', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = create876ProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('binds a delegated runtime to its child execution', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({ bound: true }))
    const result = await client.delivery.delegation.bind('org_1', 'child_1', {
      parentExecutionId: 'parent_1',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.data).toEqual({ bound: true })
    expect(String(fetch.mock.calls[0]?.[0])).toContain(
      '/executions/child_1/runtime-binding'
    )
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      parentExecutionId: 'parent_1',
      authority: 'external',
    })
  })

  it('reports.list encodes array filters with commas and pagination', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleSummary],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/reports',
      })
    )

    const result = await client.delivery.reports.list('org_1', {
      kind: ['implementation', 'review'],
      role: 'implementer',
      modelKey: ['muse-spark-1.3'],
      status: 'final',
      limit: 25,
      startingAfter: 'agexrpt_0',
    })
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/reports?kind=implementation,review&role=implementer&modelKey=muse-spark-1.3&status=final&limit=25&starting_after=agexrpt_0',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('reports.retrieve builds the report path', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleReport))

    const result = await client.delivery.reports.retrieve('org_1', 'agexrpt_1')
    expect(result.error).toBeNull()
    expect(result.data?.id).toBe('agexrpt_1')

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/reports/agexrpt_1',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('reports.finalize posts the result', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleReport))

    const result = await client.delivery.reports.finalize(
      'org_1',
      'agexrpt_1',
      {
        result: 'completed',
      }
    )
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/reports/agexrpt_1/finalize',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('executions.reports.list builds the execution history path', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleReport],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/executions/agex_1/reports',
      })
    )

    const result = await client.delivery.executions.reports.list(
      'org_1',
      'agex_1',
      { limit: 10 }
    )
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/executions/agex_1/reports?limit=10',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('runs.activity builds the run timeline path', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/runs/imprun_1/activity',
      })
    )

    const result = await client.delivery.runs.activity('org_1', 'imprun_1', {
      limit: 10,
    })
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/runs/imprun_1/activity?limit=10',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('executions.reports.create posts the report body', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(sampleReport))

    const result = await client.delivery.executions.reports.create(
      'org_1',
      'agex_1',
      {
        bodyMarkdown: '## Completed\n- API contracts',
        status: 'final',
        result: 'completed',
      }
    )
    expect(result.error).toBeNull()

    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/executions/agex_1/reports',
      expect.objectContaining({ method: 'POST' })
    )
  })
})
