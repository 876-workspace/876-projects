import { describe, expect, it, vi } from 'vitest'
import { create876ProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

describe('issue plan SDK', () => {
  it('sends patch dry runs and parses their result', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              valid: true,
              issues: [],
              content: { schema: '876.richdoc', version: 1, blocks: [] },
            },
            error: null,
          }),
          { status: 200 }
        )
    )
    const client = create876ProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    const input = {
      contentPatch: [{ op: 'remove' as const, blockId: 'a' }],
      expectedRevisionId: 'revision',
      dryRun: true as const,
    }
    const result = await client.delivery.plans.upsert('org', 'issue', input)
    expect(result.data).toMatchObject({ valid: true, issues: [] })
    expect(fetch).toHaveBeenCalledOnce()
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual(input)
  })
  it('preserves source and all validation details from the issue plan endpoint', async () => {
    const issues = [
      {
        code: 'richdoc/invalid',
        message: 'one',
        path: ['blocks', 0],
        blockId: 'a',
      },
      {
        code: 'richdoc/invalid',
        message: 'two',
        path: ['blocks', 1],
        blockId: 'b',
      },
    ]
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: null,
            error: {
              code: 'projects/invalid-request',
              message: 'Invalid plan.',
              details: { issues },
            },
          }),
          { status: 400 }
        )
    )
    const client = create876ProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })
    const result = await client.delivery.plans.upsert('org', 'issue', {
      source: '# Plan',
    })
    expect(result.error?.details).toEqual({ issues })
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      source: '# Plan',
    })
  })
})
