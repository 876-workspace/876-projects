import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential'

vi.mock('server-only', () => ({}))

import { create876ProjectsClient } from '../client'

const sampleSession = {
  object: 'projects.harness-session' as const,
  id: 'hses_1',
  tenantId: 'ten_1',
  projectId: null,
  repositoryId: null,
  userId: null,
  harnessKey: 'opencode',
  harnessVersion: '1.0.0',
  clientName: 'opencode',
  clientVersion: '1.0.0',
  externalSessionId: null,
  sourceRef: 'opencode:session-1',
  parentSessionId: null,
  status: 'active' as const,
  startedAt: 1700000000,
  endedAt: null,
  lastSeenAt: 1700000000,
  metadata: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — delivery sessions and catalog', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = create876ProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('sessions.createOrResume posts the session body', async () => {
    fetch.mockResolvedValue(jsonResponse(sampleSession))
    const result = await client.delivery.sessions.createOrResume('org_1', {
      harnessKey: 'opencode',
      sourceRef: 'opencode:session-1',
    })
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/harness-sessions',
      expect.objectContaining({ method: 'POST' })
    )
    expect(result.data?.id).toBe('hses_1')
  })

  it('sessions.retrieve builds the session path', async () => {
    fetch.mockResolvedValue(jsonResponse(sampleSession))
    const result = await client.delivery.sessions.retrieve('org_1', 'hses_1')
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/harness-sessions/hses_1',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('sessions.complete posts the completion path', async () => {
    fetch.mockResolvedValue(
      jsonResponse({ ...sampleSession, status: 'completed' })
    )
    const result = await client.delivery.sessions.complete('org_1', 'hses_1')
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/harness-sessions/hses_1/complete',
      expect.objectContaining({ method: 'POST' })
    )
    expect(result.data?.status).toBe('completed')
  })

  it('catalog.providers lists registry providers', async () => {
    fetch.mockResolvedValue(
      jsonResponse({
        object: 'list',
        data: [
          {
            object: 'projects.ai-provider',
            id: 'aipvd_1',
            key: 'openai',
            name: 'OpenAI',
            iconKey: 'openai',
            createdAt: 1700000000,
            updatedAt: 1700000000,
          },
        ],
        has_more: false,
        url: '/ai-catalog/providers',
        total_count: 1,
      })
    )
    const result = await client.delivery.catalog.providers('org_1')
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/ai-catalog/providers',
      expect.objectContaining({ method: 'GET' })
    )
    expect(result.data?.data[0]?.key).toBe('openai')
  })

  it('catalog.resolve posts attribution keys', async () => {
    fetch.mockResolvedValue(
      jsonResponse({
        object: 'projects.ai-attribution',
        provider: null,
        harness: null,
        model: null,
        route: null,
        harnessRoute: null,
      })
    )
    const result = await client.delivery.catalog.resolve('org_1', {
      harnessKey: 'custom-harness',
    })
    expect(result.error).toBeNull()
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/ai-catalog/resolve',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('executions.admission reads the read-time projection', async () => {
    fetch.mockResolvedValue(
      jsonResponse({
        state: 'repair_required',
        reasonCode: 'observer-not-attached',
        level: 'L1',
        executionId: 'agex_1',
        observedAt: 1_792_123_456,
      })
    )
    const result = await client.delivery.executions.admission('org_1', 'agex_1')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
    })
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/executions/agex_1/admission',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
