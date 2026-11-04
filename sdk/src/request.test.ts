import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { buildIntegrationRuntime } from './integration.js'
import { integrationRequest } from './integration-request.js'
import { request } from './request.js'
import { buildRuntime } from './runtime.js'
import { testCredential } from './test-credential.js'

function conflictFetch() {
  return vi.fn(async () => {
    const payload = {
      data: null,
      error: {
        code: 'projects/plan-revision-conflict',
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
  it('preserves every rich document issue', async () => {
    const issues = [
      {
        code: 'richdoc/invalid',
        message: 'First invalid block',
        path: ['blocks', 0],
        blockId: 'a',
      },
      {
        code: 'richdoc/invalid',
        message: 'Second invalid block',
        path: ['blocks', 1],
        blockId: 'b',
      },
    ]
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: null,
            error: {
              code: 'projects/invalid-request',
              message: 'Invalid request.',
              details: { issues },
            },
          }),
          { status: 400 }
        )
    )
    const result = await request(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      { method: 'PATCH', path: '/plans/plan_1' },
      dataSchema
    )
    expect(result.error?.details).toEqual({ issues })
  })
  it('identifies an absent API route without leaking query credentials', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: null,
            error: { code: 'projects/not-found', message: 'Not found.' },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } }
        )
    )
    const result = await request(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      {
        method: 'GET',
        path: '/delivery/harness-sessions/hses_1/authorization?token=private',
      },
      dataSchema
    )
    expect(result.error).toMatchObject({
      code: 'projects/not-found',
      details: {
        operation: 'GET /delivery/harness-sessions/hses_1/authorization',
        recovery: expect.stringContaining('Deploy a compatible API build'),
      },
    })
    expect(JSON.stringify(result)).not.toContain('private')
  })
  it('preserves conflict details through the service request path', async () => {
    const fetch = conflictFetch()
    const result = await request(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/plans/plan_1',
      },
      dataSchema
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.error).toMatchObject({
      code: 'projects/plan-revision-conflict',
      details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
    })
  })

  it('preserves conflict details through the integration request path', async () => {
    const fetch = conflictFetch()
    const result = await integrationRequest(
      buildIntegrationRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      'internal',
      { method: 'GET', path: '/v1/integration/exports/exp_1' },
      dataSchema
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(result.error).toMatchObject({
      code: 'projects/plan-revision-conflict',
      details: { expectedRevisionId: 'wrv_1', currentRevisionId: 'wrv_2' },
    })
  })

  it('preserves the invalid parent field through the SDK', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: null,
            error: {
              code: 'projects/issue-parent-type-invalid',
              message:
                'parentIssue must have a higher hierarchy level than the child issue.',
              param: 'parentIssue',
            },
          }),
          { status: 422 }
        )
    )
    const result = await request(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      { method: 'POST', path: '/issues' },
      dataSchema
    )
    expect(result.error).toMatchObject({
      param: 'parentIssue',
      message: expect.stringContaining('hierarchy'),
    })
  })

  it('parses errors without details', async () => {
    const fetch = vi.fn(async () => {
      const payload = {
        data: null,
        error: { code: 'projects/deleted-resource', message: 'Missing.' },
      }
      return new Response(JSON.stringify(payload), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    })
    const result = await request(
      buildRuntime({
        baseUrl: 'http://localhost:4030',
        credential: testCredential().credential,
        fetch,
      }),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/docs/pages/nope',
      },
      dataSchema
    )
    expect(result.error).toMatchObject({
      code: 'projects/deleted-resource',
    })
    expect(result.error).not.toHaveProperty('details')
  })
})
