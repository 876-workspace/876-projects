import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { buildIntegrationRuntime } from './integration'
import { integrationRequest } from './integration-request'
import { request } from './request'
import { buildRuntime } from './runtime'
import { testCredential } from './test-credential'

function conflictFetch() {
  return vi.fn(async () => {
    const payload = {
      data: null,
      error: {
        code: 'projects/wiki-revision-conflict',
        message:
          'Expected revision "wrv_1" but the current revision is "wrv_2".',
        details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
      },
    }
    return new Response(JSON.stringify(payload), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    })
  })
}

const dataSchema = z.object({ id: z.string() })

describe('client error envelopes', () => {
  it('preserves conflict details through the service request path', async () => {
    const fetch = conflictFetch()
    const result = await request(
      buildRuntime({ credential: testCredential().credential, fetch }),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/wiki/wpg_1',
      },
      dataSchema
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.error).toMatchObject({
      code: 'projects/wiki-revision-conflict',
      details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
    })
  })

  it('preserves conflict details through the integration request path', async () => {
    const fetch = conflictFetch()
    const result = await integrationRequest(
      buildIntegrationRuntime({
        credential: testCredential().credential,
        fetch,
      }),
      'internal',
      { method: 'GET', path: '/v1/integration/exports/exp_1' },
      dataSchema
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.error).toMatchObject({
      code: 'projects/wiki-revision-conflict',
      details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
    })
  })

  it('parses errors without details', async () => {
    const fetch = vi.fn(async () => {
      const payload = {
        data: null,
        error: { code: 'projects/wiki-page-not-found', message: 'Missing.' },
      }
      return new Response(JSON.stringify(payload), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    })
    const result = await request(
      buildRuntime({ credential: testCredential().credential, fetch }),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/wiki/nope',
      },
      dataSchema
    )
    expect(result.error).toMatchObject({
      code: 'projects/wiki-page-not-found',
    })
    expect(result.error).not.toHaveProperty('details')
  })
})
