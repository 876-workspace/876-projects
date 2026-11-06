import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildProjectsOperatorClient } from './server.js'
import {
  resetServiceCredentialForTest,
  serviceCredential,
} from './service-credential.js'
import { getTimeOperatorClient } from './time-client.js'

const SECRET = '876_sk_test_mcp_secret'
const PROJECTS_URL = 'https://876-projects-api.vercel.app'

function fakeCredential(headers: Record<string, string>) {
  const headersFor = vi.fn(
    async () => ({ data: headers, error: null }) as const
  )
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}

function failingCredential() {
  const headersFor = vi.fn(async () => ({
    data: null,
    error: {
      code: 'service-auth/not-configured',
      message: 'Service authentication is not configured.',
    },
  }))
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}

const fetchMock = vi.fn<typeof fetch>()

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sentHeaders(callIndex = 0) {
  return new Headers(fetchMock.mock.calls[callIndex]?.[1]?.headers)
}

const config = {
  apiUrl: 'https://projects.example.test',
  secretKey: SECRET,
  organizationId: 'org_test_123',
}

describe('projects-mcp service credential', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.PROJECTS_API_URL
    process.env.API_876_SECRET_KEY = SECRET
    delete process.env.PROJECTS_INTERNAL_KEY
    resetServiceCredentialForTest(undefined)
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue(jsonResponse(400, { data: null, error: null }))
  })

  function mockProjectsTokenExchange(expectedSecret: string) {
    fetchMock.mockImplementation(async (input, init) => {
      expect(String(input)).toBe(`${PROJECTS_URL}/service-tokens`)
      const headers = new Headers(init?.headers)
      expect(headers.get('x-876-api-key')).toBe(expectedSecret)
      return jsonResponse(200, {
        data: {
          object: 'service-token',
          accessToken: 'tok_projects',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: Math.floor(Date.now() / 1000) + 300,
          audience: 'projects',
          scopes: ['projects.platform.manage'],
          organizationId: null,
        },
        error: null,
      })
    })
  }

  it('exchanges the secret for a projects token with no legacy header', async () => {
    const now = Math.floor(Date.now() / 1000)
    fetchMock.mockImplementation(async (input, init) => {
      expect(String(input)).toBe(`${PROJECTS_URL}/service-tokens`)
      const headers = new Headers(init?.headers)
      expect(headers.get('x-876-api-key')).toBe(SECRET)
      expect(headers.get('x-internal-key')).toBeNull()
      expect(JSON.parse(String(init?.body))).toMatchObject({
        audience: 'projects',
      })
      return jsonResponse(200, {
        data: {
          object: 'service-token',
          accessToken: 'tok_projects',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: now + 300,
          audience: 'projects',
          scopes: ['projects.platform.manage'],
          organizationId: null,
        },
        error: null,
      })
    })

    const result = await serviceCredential().headersFor('projects')

    expect(result).toEqual({
      data: { 'x-876-service-token': 'tok_projects' },
      error: null,
    })
  })

  it('sends exactly the credential headers on a Projects request with no legacy key', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_projects',
    })
    resetServiceCredentialForTest(credential)

    await buildProjectsOperatorClient(config).projects.list('org_test_123')

    expect(headersFor).toHaveBeenCalledWith('projects')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const headers = sentHeaders()
    expect(headers.get('x-876-service-token')).toBe('tok_projects')
    expect(headers.get('x-internal-key')).toBeNull()
    expect(headers.get('x-876-api-key')).toBeNull()
  })

  it('maps a Projects credential failure to projects/not-configured without a request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const result =
      await buildProjectsOperatorClient(config).projects.list('org_test_123')

    expect(result).toEqual({
      data: null,
      error: expect.objectContaining({
        code: 'projects/not-configured',
        message: expect.stringContaining('service-auth/not-configured'),
      }),
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('routes Time configuration and operations through Projects with Projects credentials', async () => {
    const { credential, headersFor } = fakeCredential({
      'x-876-service-token': 'tok_projects',
    })
    resetServiceCredentialForTest(credential)

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { data: { enabled: true }, error: null })
    )
    const client = await getTimeOperatorClient(config)
    await client!.entries.list('org_test_123')

    expect(headersFor).toHaveBeenCalledWith('projects')
    expect(headersFor).not.toHaveBeenCalledWith('time')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `${config.apiUrl}/v1/host/time/configuration`
    )
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      `${config.apiUrl}/v1/host/time/entries/list`
    )
    const headers = sentHeaders(1)
    expect(headers.get('x-projects-actor-user-id')).toBe('mcp')
    expect(headers.get('x-876-service-token')).toBe('tok_projects')
    expect(headers.get('x-internal-key')).toBeNull()
    expect(headers.get('x-876-api-key')).toBeNull()
  })

  it('prefers the validated secret over host-provided env values', async () => {
    // A host env block that maps API_876_SECRET_KEY to an internal key must
    // not override the validated config secret.
    process.env.API_876_SECRET_KEY = '876_projects_internal_wrong'
    process.env.PROJECTS_INTERNAL_KEY = '876_projects_internal_wrong'
    mockProjectsTokenExchange(SECRET)

    const result = await serviceCredential(SECRET).headersFor('projects')

    expect(result).toEqual({
      data: { 'x-876-service-token': 'tok_projects' },
      error: null,
    })
  })

  it('falls back past an empty API_876_SECRET_KEY to the legacy alias', async () => {
    // Unexpanded ${VAR} host mappings arrive as empty strings; they must not
    // shadow the fallback the way `??` would let them.
    const alias = '876_sk_test_alias_secret'
    process.env.API_876_SECRET_KEY = ''
    process.env.PROJECTS_INTERNAL_KEY = alias
    mockProjectsTokenExchange(alias)

    const result = await serviceCredential().headersFor('projects')

    expect(result).toEqual({
      data: { 'x-876-service-token': 'tok_projects' },
      error: null,
    })
  })

  it('surfaces a Projects credential failure without a Time request', async () => {
    const { credential } = failingCredential()
    resetServiceCredentialForTest(credential)

    const result = await getTimeOperatorClient(config)

    expect(await result!.entries.list('org_test_123')).toEqual({
      data: null,
      error: expect.objectContaining({
        code: 'projects/not-configured',
        message: expect.stringContaining('service-auth/not-configured'),
      }),
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
