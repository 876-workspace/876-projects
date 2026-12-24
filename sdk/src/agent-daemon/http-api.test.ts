import { describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus } from '../types/agent-sessions.js'
import { createDaemonHttpApi, DAEMON_ENDPOINTS } from './http-api.js'

describe('DAEMON_ENDPOINTS', () => {
  it('authenticates machine ingestion solely with its scoped credential', async () => {
    const headersFor = vi.fn().mockResolvedValue({
      data: { 'x-876-service-token': 'synthetic-service' },
      error: null,
    })
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        data: { draining: false, repositories: [] },
        error: null,
      })
    )
    const http = createDaemonHttpApi({
      baseUrl: 'http://localhost:4030',
      organizationId: 'org_test',
      credential: { headersFor },
      fetch,
    })
    await http.post('/delivery/machines/machine/heartbeat', {}, undefined, {
      'x-876-machine-token': 'synthetic-machine',
    })
    expect(headersFor).not.toHaveBeenCalled()
    const headers = new Headers(fetch.mock.calls[0]![1].headers)
    expect(headers.get('x-876-machine-token')).toBe('synthetic-machine')
    expect(headers.has('x-876-service-token')).toBe(false)
    await http.post('/delivery/machines/enroll', {})
    expect(headersFor).toHaveBeenCalledWith('projects')
  })
  it('constructs correct changes endpoint with encoded executionId', () => {
    expect(DAEMON_ENDPOINTS.changes('agex_123')).toBe(
      '/delivery/executions/agex_123/changes'
    )
    expect(DAEMON_ENDPOINTS.changes('agex/special:123')).toBe(
      '/delivery/executions/agex%2Fspecial%3A123/changes'
    )
    expect(DAEMON_ENDPOINTS.usage('agex_123')).toBe(
      '/delivery/executions/agex_123/usage'
    )
    expect(DAEMON_ENDPOINTS.usage('agex/special:123')).toBe(
      '/delivery/executions/agex%2Fspecial%3A123/usage'
    )
    expect(DAEMON_ENDPOINTS.limits()).toBe('/delivery/limit-snapshots')
    expect(DAEMON_ENDPOINTS.accounts()).toBe('/delivery/accounts')
    expect(DAEMON_ENDPOINTS.account('ref/special:1')).toBe(
      '/delivery/accounts/ref%2Fspecial%3A1'
    )
    expect(DAEMON_ENDPOINTS.accountInstances()).toBe(
      '/delivery/account-instances'
    )
  })

  it('preserves existing endpoints', () => {
    expect(DAEMON_ENDPOINTS.bind('agex_1')).toBe(
      '/delivery/executions/agex_1/runtime-binding'
    )
    expect(DAEMON_ENDPOINTS.runtimeUpdate('agex_1')).toBe(
      '/delivery/executions/agex_1/runtime-update'
    )
    expect(DAEMON_ENDPOINTS.report('agex_1')).toBe(
      '/delivery/executions/agex_1/reports'
    )
    expect(DAEMON_ENDPOINTS.endSession('agex_1')).toBe(
      '/delivery/agent-sessions/agex_1/end'
    )
    expect(DAEMON_ENDPOINTS.commands('mach/1')).toBe(
      '/delivery/daemon/commands?machineId=mach%2F1'
    )
    expect(DAEMON_ENDPOINTS.submitCommand()).toBe('/delivery/daemon/commands')
    expect(DAEMON_ENDPOINTS.command('dcmd/1')).toBe(
      '/delivery/daemon/commands/dcmd%2F1'
    )
    expect(DAEMON_ENDPOINTS.commandAck('dcmd/1')).toBe(
      '/delivery/daemon/commands/dcmd%2F1/ack'
    )
    expect(DAEMON_ENDPOINTS.commandResult('dcmd/1')).toBe(
      '/delivery/daemon/commands/dcmd%2F1/result'
    )
    expect(DAEMON_ENDPOINTS.verificationsForRun('imprun/1:a')).toBe(
      '/delivery/runs/imprun%2F1%3Aa/verifications'
    )
    expect(DAEMON_ENDPOINTS.verification('verchk/1:a')).toBe(
      '/delivery/verifications/verchk%2F1%3Aa'
    )
  })

  it('sends PATCH requests with organization prefix and credential headers', async () => {
    const headersFor = vi.fn().mockResolvedValue({
      data: { 'x-876-service-token': 'synthetic-service' },
      error: null,
    })
    const fetch = vi.fn().mockResolvedValue(
      Response.json({
        data: { id: 'verchk_1', status: 'passed' },
        error: null,
      })
    )
    const http = createDaemonHttpApi({
      baseUrl: 'http://localhost:4030',
      organizationId: 'org_test',
      credential: { headersFor },
      fetch,
    })
    const result = await http.patch<{ id: string; status: string }>(
      DAEMON_ENDPOINTS.verification('verchk_1'),
      { status: 'passed', exitCode: 0 }
    )
    expect(result).toEqual({
      data: { id: 'verchk_1', status: 'passed' },
      error: null,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]![0]).toBe(
      'http://localhost:4030/v1/organizations/org_test/delivery/verifications/verchk_1'
    )
    expect(fetch.mock.calls[0]![1]?.method).toBe('PATCH')
    expect(fetch.mock.calls[0]![1]?.body).toBe(
      JSON.stringify({ status: 'passed', exitCode: 0 })
    )
  })
})

describe('request deadline', () => {
  it('bounds a silent API without a caller signal', async () => {
    vi.useFakeTimers()
    try {
      const http = createDaemonHttpApi({
        baseUrl: 'http://localhost:4030',
        organizationId: 'org_test',
        credential: { headersFor: async () => ({ data: {}, error: null }) },
        fetch: () => new Promise<Response>(() => undefined),
      })
      const result = http.brief('impbrf_1')
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await result).toEqual({
        data: null,
        error: {
          code: 'network/timeout',
          message:
            'Projects API did not answer within 15 s (GET /v1/organizations/org_test/delivery/briefs/impbrf_1)',
        },
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('answers with a timeout when the credential never answers before the signal fires', async () => {
    const fetch = vi.fn()
    const http = createDaemonHttpApi({
      baseUrl: 'http://localhost:4030',
      organizationId: 'org_test',
      credential: { headersFor: () => new Promise(() => undefined) },
      fetch,
    })
    const result = await http.session('agex_1', AbortSignal.timeout(50))
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('network/timeout')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('answers with a timeout when the request never answers before the signal fires', async () => {
    const http = createDaemonHttpApi({
      baseUrl: 'http://localhost:4030',
      organizationId: 'org_test',
      credential: {
        headersFor: async () => ({ data: {}, error: null }),
      },
      fetch: () => new Promise<Response>(() => undefined),
    })
    const result = await http.brief('impbrf_1', AbortSignal.timeout(50))
    expect(result.error?.code).toBe('network/timeout')
  })
})

describe('sessionStatus', () => {
  const status = { id: 'agex_1', revision: 'rev_1' } as AgentSessionStatus
  const api = (fetch: typeof globalThis.fetch) =>
    createDaemonHttpApi({
      baseUrl: 'http://localhost:4030',
      organizationId: 'org_test',
      credential: { headersFor: async () => ({ data: {}, error: null }) },
      fetch,
    })

  it('reads the status view, and gets the known answer back on a 304', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: status, error: null }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
    const http = api(fetch)
    expect(await http.sessionStatus('agex_1')).toEqual({
      data: status,
      error: null,
    })
    const again = await http.sessionStatus('agex_1', status)
    expect(again.data).toBe(status)
    expect(String(fetch.mock.calls[0]![0])).toBe(
      'http://localhost:4030/v1/organizations/org_test/delivery/agent-sessions/agex_1?view=status'
    )
    const sent = fetch.mock.calls.map(([, init]) =>
      new Headers(init.headers).get('if-none-match')
    )
    expect(sent).toEqual([null, '"rev_1"'])
  })
})
