import { describe, expect, it } from 'vitest'
import {
  agentSessionState,
  AGENT_SESSION_ACTIVE_MS,
  AGENT_SESSION_IDLE_MS,
} from './agent-sessions.js'
const startedAt = '2026-10-24T00:00:00.000Z'
const start = Date.parse(startedAt)
describe('agentSessionState', () => {
  it('uses activity and exact idle/stalled boundaries', () => {
    const input = { startedAt, lastActivityAt: null, endedAt: null }
    expect(agentSessionState(input, start)).toBe('active')
    expect(agentSessionState(input, start + AGENT_SESSION_ACTIVE_MS - 1)).toBe(
      'active'
    )
    expect(agentSessionState(input, start + AGENT_SESSION_ACTIVE_MS)).toBe(
      'idle'
    )
    expect(agentSessionState(input, start + AGENT_SESSION_IDLE_MS)).toBe(
      'stalled'
    )
    expect(
      agentSessionState(
        {
          ...input,
          lastActivityAt: new Date(start + AGENT_SESSION_IDLE_MS).toISOString(),
        },
        start + AGENT_SESSION_IDLE_MS
      )
    ).toBe('active')
  })
  it('ends regardless of recent activity', () => {
    expect(
      agentSessionState(
        { startedAt, lastActivityAt: startedAt, endedAt: startedAt },
        start
      )
    ).toBe('ended')
  })
})
