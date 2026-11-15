import { describe, expect, it, vi } from 'vitest'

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
  })
})
