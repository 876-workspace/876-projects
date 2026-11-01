import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failingCredential, testCredential } from './test-credential.js'

vi.mock('server-only', () => ({}))

import { create876ProjectsClient } from './client.js'
import { create876ProjectsOperatorClient } from './operator.js'
import { buildRuntime } from './runtime.js'
import { create876ProjectsServiceClient } from './service-client.js'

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
    const client = create876ProjectsClient({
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
  it('reads agent configuration without caller-supplied identity', async () => {
    const configuration = {
      organizationId: 'org',
      userId: 'user',
      role: 'worker',
      features: {
        liveSessions: true,
        goals: true,
        cycles: true,
        timeTracking: true,
        captures: true,
        transcriptCapture: false,
      },
    }
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: configuration, error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = create876ProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })
    expect((await client.agentConfiguration.retrieve('org')).data).toEqual(
      configuration
    )
    const url = new URL(String(mockFetch.mock.calls[0]?.[0]))
    expect(url.pathname).toBe('/v1/organizations/org/agent-configuration')
    expect(url.search).toBe('')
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
    const client = create876ProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })
    const signal = new AbortController().signal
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
    expect(init?.signal).toBe(signal)
    expect(JSON.parse(String(init?.body))).toEqual({
      result: 'partial',
      completionSummary: 'Tracking gaps remain visible.',
    })
  })

  it('adopts tracking policy v2 only through the explicit migration operation', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            object: 'projects.development-tracking-policy',
            id: 'policy',
            tenantId: 'tenant',
            projectId: 'project',
            policyVersion: 2,
            trackingMode: 'strict',
            planPolicy: 'required',
            nativeTaskSync: false,
            briefPolicy: 'delegated-only',
            reportPolicy: 'all-executions',
            verificationPolicy: 'required',
            docsImpactPolicy: 'required',
            reconciliationPolicy: 'required',
            developmentLinkPolicy: 'when-known',
            childResultVisibility: 'summary',
            repositoryBootstrapPolicy: 'link-if-known',
            transcriptCapture: 'off',
            traceCapture: 'off',
            captureMainAgent: true,
            captureSubagents: true,
            transcriptRetentionDays: 30,
            traceRetentionDays: 30,
            captureToolPayloads: false,
            workItemRoles: {},
            createdAt: 1,
            updatedAt: 2,
          },
          error: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )
    const client = create876ProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })
    const result = await client.delivery.policy.adoptV2('org', 'project')
    expect(result.error).toBeNull()
    const [url, init] = mockFetch.mock.calls[0] ?? []
    expect(String(url)).toContain('/development-policy/adopt-version')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ policyVersion: 2 })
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

  it('create876ProjectsClient exposes all resource namespaces', () => {
    const client = create876ProjectsClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })
    expect(Object.keys(client).sort()).toEqual([
      'activity',
      'agentConfiguration',
      'agentSessions',
      'auth',
      'automationRules',
      'baselines',
      'budgets',
      'calendar',
      'capacity',
      'captures',
      'clientGrants',
      'code',
      'comments',
      'customFieldValues',
      'customFields',
      'customModules',
      'cycles',
      'delivery',
      'developmentLinks',
      'discussions',
      'docs',
      'docsTeamspaces',
      'events',
      'externalWorkItems',
      'followers',
      'gantt',
      'goals',
      'guidance',
      'homeDashboard',
      'host',
      'initiatives',
      'issueDependencies',
      'issueRelations',
      'issues',
      'labels',
      'layouts',
      'modules',
      'myWork',
      'notifications',
      'planArtifacts',
      'plans',
      'presets',
      'projectBilling',
      'projectCollaborators',
      'projectCustomFields',
      'projectDependencies',
      'projectTeams',
      'projectTemplates',
      'projects',
      'rates',
      'recordAttachments',
      'releases',
      'reminders',
      'reports',
      'resourcePins',
      'runs',
      'runtime',
      'savedViews',
      'software',
      'statusUpdates',
      'taskLists',
      'teams',
      'tenants',
      'timeEntries',
      'timesheets',
      'workItemTypes',
      'workflowStates',
      'workflows',
    ])
  })

  it('exposes the workflow automation namespaces', () => {
    const client = create876ProjectsClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })
    expect(Object.keys(client.workflows).sort()).toEqual([
      'getBlueprint',
      'putBlueprint',
    ])
    expect(Object.keys(client.automationRules).sort()).toEqual([
      'create',
      'list',
      'listRuns',
      'preview',
      'remove',
      'retrieve',
      'test',
      'update',
    ])
    expect(Object.keys(client.notifications).sort()).toEqual([
      'list',
      'markRead',
    ])
    for (const method of [
      'portfolio',
      'activityUnion',
      'docsReadiness',
      'docsPageProvenance',
    ])
      expect(Object.keys(client.projects)).toContain(method)
    expect(Object.keys(client.issues)).toContain('traces')
  })

  it('the runtime falls back to PROJECTS_API_URL when baseUrl is absent', () => {
    process.env.PROJECTS_API_URL = 'http://env-api.test'
    const runtime = buildRuntime({ credential: testCredential().credential })
    expect(runtime.baseUrl).toBe('http://env-api.test')
  })

  it('an explicit baseUrl overrides the environment variable', () => {
    process.env.PROJECTS_API_URL = 'http://env-api.test'
    const runtime = buildRuntime({
      baseUrl: 'http://explicit-api.test/',
      credential: testCredential().credential,
    })
    expect(runtime.baseUrl).toBe('http://explicit-api.test')
  })

  it('the runtime falls back to localhost:4030 when both baseUrl and env are absent', () => {
    const runtime = buildRuntime({ credential: testCredential().credential })
    expect(runtime.baseUrl).toBe('http://localhost:4030')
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

    const client = create876ProjectsClient({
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
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
          'x-request-id': 'req_xyz',
        },
      }
    )
  })

  it('gives the operator the service surface plus platform administration resources', () => {
    const operatorClient = create876ProjectsOperatorClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })
    const serviceClient = create876ProjectsServiceClient({
      baseUrl: 'http://test.api',
      credential: testCredential().credential,
    })

    const adminResources = [
      'guidanceAdmin',
      'importJobs',
      'integrationClients',
      'metrics',
      'webhookEndpoints',
    ]
    expect(Object.keys(operatorClient).sort()).toEqual(
      [...Object.keys(serviceClient), ...adminResources].sort()
    )
    for (const key of adminResources)
      expect(Object.keys(serviceClient)).not.toContain(key)
  })

  it('returns projects/not-configured when the credential rejects', async () => {
    const client = create876ProjectsClient({
      baseUrl: 'http://projects.test',
      credential: failingCredential().credential,
    })
    const result = await client.tenants.retrieve('org_1')
    expect(result).toEqual({
      data: null,
      error: {
        code: 'projects/not-configured',
        message: 'The Projects client is not configured.',
      },
    })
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

    const client = create876ProjectsClient({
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
        headers: {
          'Content-Type': 'application/json',
          'x-876-service-token': 'tok_test_projects',
        },
        body: JSON.stringify({ organizationId: 'org_99' }),
      }
    )
  })
})
