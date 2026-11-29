import { describe, expect, it, vi } from 'vitest'

import { clientIdentityHeaders } from '@876/projects/client-compat'
import { runtimeObserverRegistrationSchema } from '@876/projects/contracts'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import { createLaunchProjectsClient } from './projects.js'
import { cliClientIdentity } from './version.js'

function createRuntimeEvent(
  overrides: Partial<RuntimeEventIngest> = {}
): RuntimeEventIngest {
  return {
    sourceEventId: 'native_1:0:0',
    credentialId: 'rtcred_1',
    occurredAt: 1_800_000_000,
    organizationId: 'org_123',
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude',
    harnessVersion: null,
    source: 'native-log',
    kind: 'turn.started',
    turnId: 't1',
    nativeItemId: null,
    safeAttributes: { provenance: 'stream' },
    ...overrides,
  }
}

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

  it('posts runtime events with bearer auth and counts accepted non-duplicate items', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          data: [
            { event: { id: 'rtev_1' }, duplicate: false },
            { event: { id: 'rtev_2' }, duplicate: true },
          ],
        },
        202
      )
    )
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })
    const events = [
      createRuntimeEvent({ sourceEventId: 'native_1:0:0' }),
      createRuntimeEvent({ sourceEventId: 'native_1:10:0' }),
    ]

    const result = await client.ingestRuntimeEvents('pjrt_token_1', events)

    expect(result).toEqual({ data: { accepted: 1 }, error: null })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://projects.example/v1/organizations/org_123/runtime/events',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer pjrt_token_1',
          ...clientIdentityHeaders(cliClientIdentity()),
        },
        body: JSON.stringify({ events }),
        signal: expect.any(AbortSignal),
      }
    )
  })

  it('accepts a direct accepted count payload from runtime events endpoint', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ data: { accepted: 3 } }, 202)
    )
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const result = await client.ingestRuntimeEvents('pjrt_token_1', [
      createRuntimeEvent(),
    ])

    expect(result).toEqual({ data: { accepted: 3 }, error: null })
  })

  it('preserves HTTP status on 401 and 400 error responses from runtime events', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: 'projects/runtime-credential-invalid',
              message: 'The runtime observer credential is invalid or revoked.',
            },
          },
          401
        )
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: 'projects/bad-request',
              message: 'Invalid event batch.',
            },
          },
          400
        )
      )
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const unauthorized = await client.ingestRuntimeEvents('pjrt_bad', [
      createRuntimeEvent(),
    ])
    const badRequest = await client.ingestRuntimeEvents('pjrt_ok', [
      createRuntimeEvent(),
    ])

    expect(unauthorized).toEqual({
      data: null,
      error:
        'The runtime observer credential is invalid or revoked. | code: projects/runtime-credential-invalid',
      status: 401,
    })
    expect(badRequest).toEqual({
      data: null,
      error: 'Invalid event batch. | code: projects/bad-request',
      status: 400,
    })
  })

  it('preserves HTTP status on non-JSON 5xx responses and omits status on network errors', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token <')
        },
      } as unknown as Response)
      .mockRejectedValueOnce(new TypeError('fetch failed'))
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const badGateway = await client.ingestRuntimeEvents('pjrt_ok', [
      createRuntimeEvent(),
    ])
    const offline = await client.ingestRuntimeEvents('pjrt_ok', [
      createRuntimeEvent(),
    ])

    expect(badGateway).toEqual({
      data: null,
      error: 'HTTP 502',
      status: 502,
    })
    expect(offline).toEqual({
      data: null,
      error: 'fetch failed',
    })
  })

  it('forwards machineId when registering a runtime observer', async () => {
    const bodies: unknown[] = []
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(init?.body ? JSON.parse(String(init.body)) : null)
      return jsonResponse({ data: { id: 'rtobs_2' } })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const registered = await client.registerObserver({
      externalSessionId: 'thread_7',
      harnessKey: 'claude-code',
      machineId: 'mach_77',
    })

    expect(registered).toEqual({ data: { id: 'rtobs_2' }, error: null })
    expect(bodies[0]).toMatchObject({
      externalSessionId: 'thread_7',
      harnessKey: 'claude-code',
      machineId: 'mach_77',
    })
  })

  it('normalizes observer registration payloads against the API schema and rejects blank/overlong session ids before sending', async () => {
    const bodies: unknown[] = []
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(init?.body ? JSON.parse(String(init.body)) : null)
      return jsonResponse({ data: { id: 'rtobs_clean' } })
    })
    const client = createLaunchProjectsClient(CONFIG, {
      fetch: fetchImpl as unknown as typeof fetch,
      credential: stubCredential(),
    })

    const cleaned = await client.registerObserver({
      executionId: '   ',
      adapterInstanceId: '   ',
      projectId: '   ',
      externalSessionId: '  native-session-1  ',
      harnessKey: '  claude-code  ',
      harnessVersion: `  ${'1'.repeat(140)}  `,
      machineId: '   ',
    })
    expect(cleaned).toEqual({ data: { id: 'rtobs_clean' }, error: null })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const sent = bodies[0] as Record<string, unknown>
    expect(runtimeObserverRegistrationSchema.parse(sent)).toEqual(sent)
    expect(sent).toEqual({
      externalSessionId: 'native-session-1',
      harnessKey: 'claude-code',
      harnessVersion: '1'.repeat(100),
    })

    // Null projectId is also omitted so older/stricter validators never reject it.
    const noProject = await client.registerObserver({
      executionId: ' agex_1 ',
      adapterInstanceId: ` ${'a'.repeat(350)} `,
      projectId: null,
      externalSessionId: 'native-session-2',
      harnessKey: 'codex',
      harnessVersion: null,
    })
    expect(noProject).toEqual({ data: { id: 'rtobs_clean' }, error: null })
    const sent2 = bodies[1] as Record<string, unknown>
    expect(runtimeObserverRegistrationSchema.parse(sent2)).toEqual(sent2)
    expect(sent2).not.toHaveProperty('projectId')
    expect(sent2.executionId).toBe('agex_1')
    expect(sent2.adapterInstanceId).toBe('a'.repeat(300))

    // Blank or >300-char externalSessionId fails locally without sending an invalid HTTP request.
    const blankSid = await client.registerObserver({
      externalSessionId: '   ',
      harnessKey: 'codex',
    })
    const overlongSid = await client.registerObserver({
      externalSessionId: 's'.repeat(301),
      harnessKey: 'codex',
    })
    expect(blankSid.data).toBeNull()
    expect(blankSid.error).toMatch(/externalSessionId/i)
    expect(overlongSid.data).toBeNull()
    expect(overlongSid.error).toMatch(/externalSessionId/i)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})
