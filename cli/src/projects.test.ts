import { describe, expect, it, vi } from 'vitest'

import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import {
  createLaunchProjectsClient,
  resolveLaunchProjectsConfig,
} from './projects.js'

const CONFIG = {
  baseUrl: 'https://projects.example',
  organizationId: 'org_123',
  secretKey: 'sk_test',
  apiUrl: 'https://api.example',
}

function stubCredential(): ServiceCredential {
  return {
    headersFor: vi.fn(async () => ({
      data: { authorization: 'Service test-token' },
      error: null,
    })),
  } as unknown as ServiceCredential
}

function jsonResponse(payload: unknown, status = 200): Response {
  const envelope = payload as {
    data?: Record<string, unknown>
    error?: { code: string; message?: string }
  }
  if (envelope.data?.id === 'agex_1') {
    envelope.data = {
      object: 'projects.execution',
      tenantId: 'tenant_1',
      runId: 'imprun_1',
      stepId: null,
      briefId: null,
      parentExecutionId: 'agex_0',
      role: 'implementer',
      harnessKey: 'codex',
      harnessVersion: null,
      routeKey: null,
      rawProfile: null,
      modelKey: null,
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      status: 'running',
      startedAt: 1,
      finishedAt: null,
      exitCode: null,
      terminationReason: null,
      reportMarkdown: null,
      reportSummary: null,
      reportResult: null,
      accepted: false,
      createdAt: 1,
      updatedAt: 1,
      ...envelope.data,
    }
  } else if (envelope.data?.id === 'pjdt_1') {
    envelope.data = {
      object: 'projects.delegation-token',
      tenantId: 'tenant_1',
      executionId: 'agex_1',
      runId: 'imprun_1',
      createdAt: 1,
      ...envelope.data,
    }
  } else if (envelope.data?.id === 'rtobs_1') {
    envelope.data = {
      object: 'projects.runtime-observer',
      projectId: null,
      externalSessionId: 'launcher:agex_1',
      harnessKey: 'claude',
      harnessVersion: '1.2.3',
      health: 'active',
      lastHeartbeatAt: null,
      lastRecognizedEventAt: null,
      recognizedEventCount: 0,
      malformedEventCount: 0,
      startedAt: 1,
      stoppedAt: null,
      ...envelope.data,
    }
  }
  const responsePayload = {
    data: envelope.data ?? null,
    error: envelope.error
      ? {
          ...envelope.error,
          message: envelope.error.message ?? envelope.error.code,
        }
      : null,
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => responsePayload,
  } as Response
}

describe('resolveLaunchProjectsConfig', () => {
  const stored = {
    apiKey: 'sk_stored',
    apiUrl: 'https://api.example',
    projectsApiUrl: 'https://projects.example/',
    organizationId: 'org_stored',
  }
  it('uses stored login when the environment names no API URL', () => {
    expect(
      resolveLaunchProjectsConfig(
        { PROJECTS_ORGANIZATION_ID: 'org_env', PROJECTS_INTERNAL_KEY: 'k' },
        stored
      ).data
    ).toEqual({
      baseUrl: 'https://projects.example',
      organizationId: 'org_stored',
      secretKey: 'sk_stored',
      apiUrl: 'https://api.example',
    })
  })
  it('keeps an explicit environment API URL over stored login', () => {
    expect(
      resolveLaunchProjectsConfig(
        {
          PROJECTS_API_URL: 'http://localhost:9',
          PROJECTS_ORGANIZATION_ID: 'org_env',
          PROJECTS_INTERNAL_KEY: 'k',
        },
        stored
      ).data?.organizationId
    ).toBe('org_env')
  })
  it('resolves config from environment', () => {
    const resolved = resolveLaunchProjectsConfig({
      PROJECTS_API_URL: 'https://projects.example/',
      PROJECTS_ORGANIZATION_ID: 'org_123',
      API_876_SECRET_KEY: 'sk_test',
      API_URL: 'https://api.example',
    })
    expect(resolved.error).toBeNull()
    expect(resolved.data).toEqual(CONFIG)
  })

  it('fails closed when organization or secret is missing', () => {
    expect(
      resolveLaunchProjectsConfig({ API_876_SECRET_KEY: 'sk' }).error
    ).toContain('PROJECTS_ORGANIZATION_ID')
    expect(
      resolveLaunchProjectsConfig({ PROJECTS_ORGANIZATION_ID: 'org' }).error
    ).toContain('API_876_SECRET_KEY')
  })
})

describe('createLaunchProjectsClient', () => {
  it('retrieves organization routing policy through the configured credential', async () => {
    const routing = {
      policy: {
        harnessOrder: ['codex'],
        modelsByHarness: { codex: 'model-key' },
      },
      resolvedModels: { codex: 'native-model' },
    }
    const fetchImpl = vi.fn(async () => jsonResponse({ data: routing }))
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    expect(await client.agentRouting!()).toEqual({ data: routing, error: null })
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining('/organizations/org_123/agent-routing'),
      expect.objectContaining({ method: 'GET' })
    )
  })
  it('exchanges the configured key and authenticates child creation', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('/service-tokens'))
        return jsonResponse({
          data: {
            object: 'service-token',
            accessToken: 'token',
            tokenType: 'Bearer',
            expiresIn: 300,
            expiresAt: Math.floor(Date.now() / 1000) + 300,
            audience: 'projects',
            scopes: [],
            organizationId: null,
          },
        })
      return jsonResponse({ data: { id: 'agex_1' } })
    })
    const client = createLaunchProjectsClient(
      { ...CONFIG, secretKey: '876_sk_test_example' },
      { fetch: fetchImpl as unknown as typeof fetch }
    )
    expect(
      await client.createExecution('imprun_1', {
        role: 'implementer',
        parentExecutionId: 'agex_0',
        harnessKey: 'codex',
      })
    ).toEqual({ data: { id: 'agex_1' }, error: null })
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://projects.example/service-tokens',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-876-api-key': '876_sk_test_example',
        }),
      })
    )
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining('/executions'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-876-service-token': 'token' }),
      })
    )
  })
  it('creates executions with the service credential', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ data: { id: 'agex_1' } })
    )
    const credential = stubCredential()
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential,
    })
    const result = await client.createExecution('imprun_1', {
      role: 'implementer',
      parentExecutionId: 'agex_0',
      harnessKey: 'codex',
    })
    expect(result).toEqual({ data: { id: 'agex_1' }, error: null })
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://projects.example/v1/organizations/org_123/delivery/runs/imprun_1/executions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Service test-token',
        }),
      })
    )
    expect(credential.headersFor).toHaveBeenCalledWith('projects')
  })

  it('updates executions and issues/revokes delegation tokens', async () => {
    const calls: Array<{ url: string; method: string }> = []
    const fetchImpl = vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push({ url, method: init?.method ?? 'GET' })
      if (url.endsWith('/revoke'))
        return jsonResponse({ data: { revoked: true } })
      if (url.endsWith('/delegation-tokens'))
        return jsonResponse({
          data: { id: 'pjdt_1', token: 'pjdt_secret', expiresAt: 999 },
        })
      return jsonResponse({ data: { id: 'agex_1' } })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    await client.updateExecution('agex_1', { status: 'completed', exitCode: 0 })
    const issued = await client.issueDelegationToken('agex_1', {
      ttlSeconds: 3600,
      createdByExecutionId: 'agex_0',
    })
    expect(issued.data).toEqual({
      id: 'pjdt_1',
      token: 'pjdt_secret',
      expiresAt: 999,
    })
    const revoked = await client.revokeDelegationToken('pjdt_1')
    expect(revoked).toEqual({ data: true, error: null })
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'PATCH https://projects.example/v1/organizations/org_123/delivery/executions/agex_1',
      'POST https://projects.example/v1/organizations/org_123/delivery/executions/agex_1/delegation-tokens',
      'POST https://projects.example/v1/organizations/org_123/delivery/delegation-tokens/pjdt_1/revoke',
    ])
  })

  it('registers observers and mints/revokes ingestion credentials', async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('/revoke'))
        return jsonResponse({ data: { revoked: true } })
      if (url.endsWith('/credentials'))
        return jsonResponse({
          data: { id: 'rtcred_1', token: 'pjrt_secret', expiresAt: 999 },
        })
      return jsonResponse({ data: { id: 'rtobs_1' } })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    const registered = await client.registerObserver({
      externalSessionId: 'launcher:agex_1',
      harnessKey: 'claude',
      harnessVersion: '1.2.3',
    })
    expect(registered).toEqual({ data: { id: 'rtobs_1' }, error: null })
    const minted = await client.mintObserverCredential('rtobs_1', {
      ttlSeconds: 3600,
    })
    expect(minted.data).toEqual({
      id: 'rtcred_1',
      token: 'pjrt_secret',
      expiresAt: 999,
    })
    const revoked = await client.revokeObserverCredential('rtcred_1')
    expect(revoked).toEqual({ data: true, error: null })
    expect(calls).toEqual([
      'POST https://projects.example/v1/organizations/org_123/runtime/observers',
      'POST https://projects.example/v1/organizations/org_123/runtime/observers/rtobs_1/credentials',
      'POST https://projects.example/v1/organizations/org_123/runtime/observer-credentials/rtcred_1/revoke',
    ])
    expect(client.runtimeOtlpEndpoint()).toBe(
      'https://projects.example/v1/organizations/org_123/runtime/otlp'
    )
  })

  it('maps transport, HTTP, and shape failures to errors', async () => {
    const down = createLaunchProjectsClient(CONFIG, {
      fetch: (async () => {
        throw new Error('connection refused')
      }) as unknown as typeof fetch,
      credential: stubCredential(),
    })
    expect(
      (
        await down.createExecution('r', {
          role: 'implementer',
          parentExecutionId: 'p',
          harnessKey: 'codex',
        })
      ).error
    ).toContain('No internet connection')

    const denied = createLaunchProjectsClient(CONFIG, {
      fetch: (async () =>
        jsonResponse(
          { error: { code: 'auth/forbidden' } },
          403
        )) as unknown as typeof fetch,
      credential: stubCredential(),
    })
    expect(
      (
        await denied.createExecution('r', {
          role: 'implementer',
          parentExecutionId: 'p',
          harnessKey: 'codex',
        })
      ).error
    ).toContain('auth/forbidden')

    const malformed = createLaunchProjectsClient(CONFIG, {
      fetch: (async () =>
        jsonResponse({ data: { nope: true } })) as unknown as typeof fetch,
      credential: stubCredential(),
    })
    expect(
      (
        await malformed.createExecution('r', {
          role: 'implementer',
          parentExecutionId: 'p',
          harnessKey: 'codex',
        })
      ).error
    ).toContain('invalid response')
  })

  it('finds the final report across interim reports and pages until it appears', async () => {
    const reports = (overrides: Partial<Record<string, unknown>>) => ({
      object: 'projects.execution-report',
      id: 'agrep_1',
      tenantId: 'tenant_1',
      executionId: 'agex_1',
      sequence: 1,
      kind: 'implementation',
      status: 'partial',
      result: null,
      title: 'Progress',
      summary: 'Still working',
      bodyMarkdown: 'Work continues',
      sourceRef: null,
      supersedesReportId: null,
      submittedAt: 1,
      finalizedAt: null,
      createdAt: 1,
      updatedAt: 1,
      ...overrides,
    })
    const pages: Array<{ data: unknown[]; has_more: boolean }> = []
    const calls: string[] = []
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url)
      const index = calls.length - 1
      const page = pages[index]
      return jsonResponse({
        data: {
          object: 'list',
          data: page.data,
          has_more: page.has_more,
          total_count: page.data.length,
          url,
        },
      })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    // Newest page holds no final report; the older page does.
    pages.push({
      data: [reports({ id: 'agrep_10', sequence: 5, status: 'superseded' })],
      has_more: true,
    })
    pages.push({
      data: [
        reports({
          id: 'agrep_3',
          sequence: 2,
          status: 'final',
          result: 'completed',
          summary: 'Done',
        }),
        reports({ id: 'agrep_2', sequence: 1, status: 'superseded' }),
      ],
      has_more: false,
    })
    expect(await client.finalReport('agex_1')).toEqual({
      data: { result: 'completed', summary: 'Done' },
      error: null,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(calls[1]).toContain('starting_after=agrep_10')
  })

  it('returns null without a final report anywhere in the history', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: 0,
          url: '',
        },
      })
    )
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    expect(await client.finalReport('agex_1')).toEqual({
      data: null,
      error: null,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('maps report list failures instead of reading the page', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { code: 'auth/forbidden' } }, 403)
    )
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    const failed = await client.finalReport('agex_1')
    expect(failed.error).toContain('auth/forbidden')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('preserves API field diagnostics for a rejected child execution', async () => {
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: (async () =>
        jsonResponse(
          {
            error: {
              code: 'projects/invalid-request',
              message: 'The request could not be processed.',
              param: 'taskId',
              description: 'Unknown field taskId',
            },
          },
          400
        )) as unknown as typeof fetch,
      credential: stubCredential(),
    })
    const result = await client.createExecution('r', {
      role: 'implementer',
      parentExecutionId: 'p',
      harnessKey: 'codex',
    })
    expect(result.error).toContain('projects/invalid-request')
    expect(result.error).toContain('taskId')
    expect(result.error).toContain('Unknown field taskId')
  })
})
