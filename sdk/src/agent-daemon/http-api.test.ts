import { describe, expect, it } from 'vitest'

import { DAEMON_ENDPOINTS } from './http-api.js'

describe('DAEMON_ENDPOINTS', () => {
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
