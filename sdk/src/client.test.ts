import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failingCredential, testCredential } from './test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from './client.js'
import { clientIdentityHeaders } from './client-compat.js'
import { createProjectsOperatorClient } from './operator.js'
import { buildRuntime } from './runtime.js'
import { SDK_VERSION } from './sdk-version.js'
import { createProjectsServiceClient } from './service-client.js'

const defaultClientHeaders = clientIdentityHeaders({
  name: 'projects-sdk',
  version: SDK_VERSION,
})

describe('client / runtime', () => {
  it('exposes Runs alongside the compatible delivery namespace', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: { code: 'test', message: 'test' },
        }),
        {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }
      )
    )
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })
    await client.runs.runs.retrieve('org', 'run')
    await client.delivery.runs.retrieve('org', 'run')
    expect(new URL(String(mockFetch.mock.calls[0]?.[0])).pathname).toBe(
      '/v1/organizations/org/runs/runs/run'
    )
    expect(new URL(String(mockFetch.mock.calls[1]?.[0])).pathname).toBe(
      '/v1/organizations/org/delivery/runs/run'
    )
  })
  it('preserves structured completion blockers through the request envelope', async () => {
    const error = {
      code: 'projects/completion-blocked',
      message: 'Outstanding delivery evidence.',
      blockers: [
        { kind: 'reports', ids: ['execution'] },
        { kind: 'orchestrator', ids: ['run'] },
      ],
    }
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: null, error }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })
    const controller = new AbortController()
    const signal = controller.signal
    expect(
      await client.delivery.runs.complete(
        'org',
        'run',
        { signal },
        {
          result: 'partial',
          completionSummary: 'Tracking gaps remain visible.',
        }
      )
    ).toEqual({
      data: null,
      error,
    })
    const [, init] = mockFetch.mock.calls[0] ?? []
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    controller.abort()
    expect(init?.signal?.aborted).toBe(true)
    expect(JSON.parse(String(init?.body))).toEqual({
      result: 'partial',
      completionSummary: 'Tracking gaps remain visible.',
    })
  })
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.PROJECTS_API_URL
    delete process.env.PROJECTS_URL
    delete process.env.NEXT_PUBLIC_PROJECTS_API_URL
    delete process.env.NEXT_PUBLIC_PROJECTS_URL
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('requires explicit configuration even when deployment environment is present', () => {
    process.env.PROJECTS_API_URL = 'http://env-api.test'
    expect(() =>
      buildRuntime({
        baseUrl: '',
        credential: testCredential().credential,
      })
    ).toThrow('Projects baseUrl is required.')
  })

  it('an explicit baseUrl overrides the environment variable', () => {
    process.env.PROJECTS_API_URL = 'http://env-api.test'
    const runtime = buildRuntime({
      baseUrl: 'http://explicit-api.test/',
      credential: testCredential().credential,
    })
    expect(runtime.baseUrl).toBe('http://explicit-api.test')
  })

  it('the request sends the service token headers', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            object: 'projects.tenant',
            id: 'ten_1',
            organizationId: 'org_1',
            triageProjectId: null,
            createdAt: 100,
            updatedAt: 100,
          },
          error: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      requestId: 'req_xyz',
      fetch: mockFetch,
    })

    const result = await client.tenants.retrieve('org_1')
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: 'ten_1',
      organizationId: 'org_1',
      triageProjectId: null,
      createdAt: 100,
      updatedAt: 100,
    })
    expect(result.error).toBeNull()

    expect(mockFetch).toHaveBeenCalledWith(
      'http://projects.test/v1/tenants/org_1',
      {
        method: 'GET',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          'x-request-id': 'req_xyz',
          ...defaultClientHeaders,
        },
      }
    )
  })

  it('gives the operator the service surface plus platform administration resources', () => {
    const operatorClient = createProjectsOperatorClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })
    const serviceClient = createProjectsServiceClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })

    const adminResources = [
      'aiCatalogAdmin',
      'guidanceAdmin',
      'importJobs',
      'integrationClients',
      'integrationMetrics',
      'webhookEndpoints',
    ]
    expect(Object.keys(operatorClient).sort()).toEqual(
      [...Object.keys(serviceClient), ...adminResources].sort()
    )
    for (const key of adminResources)
      expect(Object.keys(serviceClient)).not.toContain(key)
  })

  it('returns projects/not-configured when the credential rejects', async () => {
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: failingCredential().credential,
    })
    const result = await client.tenants.retrieve('org_1')
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/not-configured' })
    // The message names the credential failure so outages are diagnosable.
    expect(result.error?.message).toMatch(
      /^The Projects client is not configured\. Credential failure: /
    )
  })

  it('tenants.ensure sends POST /v1/tenants/ensure with organizationId in body', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            object: 'projects.tenant',
            id: 'ten_1',
            organizationId: 'org_99',
            triageProjectId: 'prj_triage',
            createdAt: 100,
            updatedAt: 100,
          },
          error: null,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })

    const result = await client.tenants.ensure('org_99')
    expect(result.data).toEqual({
      object: 'projects.tenant',
      id: 'ten_1',
      organizationId: 'org_99',
      triageProjectId: 'prj_triage',
      createdAt: 100,
      updatedAt: 100,
    })
    expect(result.error).toBeNull()

    expect(mockFetch).toHaveBeenCalledWith(
      'http://projects.test/v1/tenants/ensure',
      {
        method: 'POST',
        signal: expect.any(AbortSignal),
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          ...defaultClientHeaders,
        },
        body: JSON.stringify({ organizationId: 'org_99', onboarding: false }),
      }
    )
  })

  it('tenants.ensure forwards an onboarding request in the body', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            object: 'projects.tenant',
            id: 'ten_1',
            organizationId: 'org_99',
            triageProjectId: 'prj_triage',
            createdAt: 100,
            updatedAt: 100,
          },
          error: null,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })

    await client.tenants.ensure('org_99', { onboarding: true })

    expect(mockFetch).toHaveBeenCalledWith(
      'http://projects.test/v1/tenants/ensure',
      expect.objectContaining({
        body: JSON.stringify({ organizationId: 'org_99', onboarding: true }),
      })
    )
  })
})
