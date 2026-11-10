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

describe('resources — delivery runtime capabilities', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('retrieves runtime capabilities via retrieve() and direct call', async () => {
    const payload = {
      transcriptUpload: false,
      remoteContinue: false,
      cloudRunners: false,
      modelGuidance: false,
      traceRetentionDays: null,
    }
    fetch.mockResolvedValue(jsonResponse(payload))

    const res1 = await client.delivery.runtimeCapabilities.retrieve('org_1')
    expect(res1.data).toEqual(payload)
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/runtime-capabilities',
      expect.objectContaining({ method: 'GET' })
    )

    fetch.mockResolvedValue(
      jsonResponse({
        transcriptUpload: true,
        remoteContinue: true,
        cloudRunners: true,
        modelGuidance: false,
        traceRetentionDays: 30,
      })
    )
    const res2 = await client.delivery.runtimeCapabilities('org_1')
    expect(res2.data).toEqual({
      transcriptUpload: true,
      remoteContinue: true,
      cloudRunners: true,
      modelGuidance: false,
      traceRetentionDays: 30,
    })
  })
})
