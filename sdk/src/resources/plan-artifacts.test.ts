import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
vi.mock('../credential-headers.js', () => ({
  credentialHeaders: vi.fn(async () => ({
    data: { 'x-876-service-token': 'token' },
    error: null,
  })),
}))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createPlanArtifactsResource } from './plan-artifacts.js'
const mock = vi.mocked(request)

beforeEach(() => mock.mockReset())

describe('Plan artifact transport', () => {

  it('reads content bytes with the delivered policy', async () => {
    const bytes = new TextEncoder().encode('<p>hi</p>')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'",
      }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createPlanArtifactsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )
    const result = await withFetch.readContent(
      'org_1',
      'prj_1',
      'art_1',
      2,
      'usr_1'
    )
    expect(result.error).toBeNull()
    expect(result.data?.contentSecurityPolicy).toBe("default-src 'none'")
    expect(new TextDecoder().decode(result.data?.bytes)).toBe('<p>hi</p>')
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/versions/2/content',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'x-876-actor-user-id': 'usr_1',
          'x-876-service-token': 'token',
        }),
      })
    )
  })

  it('maps content errors to client envelopes without bytes', async () => {
    const fetch = vi.fn(async () => ({
      ok: false,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        data: null,
        error: { code: 'projects/artifact-revoked', message: 'revoked' },
      }),
    }))
    const withFetch = createPlanArtifactsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )
    const result = await withFetch.readContent('org_1', 'prj_1', 'art_1', 1)
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/artifact-revoked' })
  })
})
