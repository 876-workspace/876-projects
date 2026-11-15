import { describe, expect, it, vi } from 'vitest'

import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import { createLaunchProjectsClient } from './projects.js'

const CONFIG = {
  baseUrl: 'https://projects.example',
  organizationId: 'org_123',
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
  if (envelope.data?.id === 'pjdt_1') {
    envelope.data = {
      object: 'projects.delegation-token',
      tenantId: 'tenant_1',
      executionId: 'agex_1',
      runId: 'imprun_1',
      createdAt: 1,
      ...envelope.data,
    }
  } else if (
    typeof envelope.data?.id === 'string' &&
    envelope.data.id.startsWith('rtobs_')
  ) {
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

describe('createLaunchProjectsClient', () => {
  it('issues and revokes delegation tokens', async () => {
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

  it('forwards machineId on registerObserver and posts runtime events with bearer auth', async () => {
    const calls: { url: string; auth: string | undefined; body: unknown }[] = []
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined
      calls.push({
        url,
        auth: headers?.authorization,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      })
      if (url.endsWith('/runtime/events'))
        return jsonResponse({ data: [] }, 201)
      return jsonResponse({ data: { id: 'rtobs_2' } })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const reg = await client.registerObserver({
      externalSessionId: 'thread_7',
      harnessKey: 'claude-code',
      machineId: 'mach_77',
    })
    expect(reg).toEqual({ data: { id: 'rtobs_2' }, error: null })
    expect(calls[0]?.body).toMatchObject({
      externalSessionId: 'thread_7',
      harnessKey: 'claude-code',
      machineId: 'mach_77',
    })

    const ingested = await client.ingestRuntimeEvents?.('pjrt_mem_secret', [
      {
        sourceEventId: 't3:thread_7:session:started',
        credentialId: 'rtcred_7',
        occurredAt: 1700000000,
        organizationId: 'org_123',
        externalSessionId: 'thread_7',
        harnessKey: 'claude-code',
        source: 'mcp',
        kind: 'session.started',
        safeAttributes: { provenance: 't3', status: 'running' },
      },
    ])
    expect(ingested).toEqual({ data: true, error: null })
    expect(calls[1]).toEqual({
      url: 'https://projects.example/v1/organizations/org_123/runtime/events',
      auth: 'Bearer pjrt_mem_secret',
      body: {
        events: [
          expect.objectContaining({
            sourceEventId: 't3:thread_7:session:started',
            kind: 'session.started',
            source: 'mcp',
          }),
        ],
      },
    })
  })
})
