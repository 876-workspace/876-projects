import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildRuntime } from './runtime.js'
import { buildIntegrationRuntime } from './integration.js'
import { createProjectsServiceCredential } from './service-credential.js'
import { requireProjectsBaseUrl } from './base-url.js'
import { testCredential } from './test-credential.js'

afterEach(() => vi.unstubAllEnvs())

describe('explicit Projects configuration', () => {
  it('accepts absolute URLs and same-origin hosts without inventing an origin', () => {
    expect(requireProjectsBaseUrl(' https://projects.example/api/ ')).toBe(
      'https://projects.example/api'
    )
    expect(requireProjectsBaseUrl('/api/')).toBe('/api')
    expect(requireProjectsBaseUrl('/')).toBe('/')
  })

  it.each([undefined, '', ' '])(
    'rejects missing URL %s independently of deployment env',
    (baseUrl) => {
      vi.stubEnv('PROJECTS_API_URL', 'https://unexpected.example')
      expect(() => requireProjectsBaseUrl(baseUrl)).toThrow(
        'Projects baseUrl is required.'
      )
    }
  )

  it.each(['//unexpected.example', 'file:///tmp/projects', 'localhost:4030'])(
    'rejects unsafe URL %s',
    (baseUrl) => {
      expect(() => requireProjectsBaseUrl(baseUrl)).toThrow(TypeError)
    }
  )

  it('rejects competing session and service authority', () => {
    expect(() =>
      buildRuntime({
        baseUrl: '/api',
        accessToken: 'session',
        credential: testCredential().credential,
      })
    ).toThrow('either a session token or a service credential')
  })

  it('does not discover deployment env for integration or credential clients', () => {
    vi.stubEnv('PROJECTS_API_URL', 'https://unexpected.example')
    expect(() =>
      buildIntegrationRuntime({
        baseUrl: '',
        credential: testCredential().credential,
      })
    ).toThrow('Projects baseUrl is required.')
    expect(() =>
      createProjectsServiceCredential({
        baseUrl: '',
        secretKey: 'local-secret',
      })
    ).toThrow('Projects baseUrl is required.')
  })

  it('exchanges an independently hosted key only at the configured Projects API', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 300
    const transport = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          object: 'service-token',
          accessToken: 'local-token',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt,
          audience: 'projects',
          scopes: [],
          organizationId: null,
        },
        error: null,
      })
    )
    const credential = createProjectsServiceCredential({
      baseUrl: 'https://self-host.example',
      secretKey: 'a-local-instance-key',
      fetch: transport,
    })
    expect(await credential.headersFor('projects')).toEqual({
      data: { 'x-876-service-token': 'local-token' },
      error: null,
    })
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0]?.[0]).toBe(
      'https://self-host.example/service-tokens'
    )
    expect(transport.mock.calls[0]?.[1]?.headers).toMatchObject({
      'x-876-api-key': 'a-local-instance-key',
    })
  })
})
