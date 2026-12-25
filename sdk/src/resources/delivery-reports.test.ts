import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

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
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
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
})
