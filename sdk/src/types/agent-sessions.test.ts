import { describe, expect, it } from 'vitest'
import {
  unfinishedChildren,
  agentSessionState,
  AGENT_SESSION_ACTIVE_MS,
  AGENT_SESSION_IDLE_MS,
  type AgentSession,
} from './agent-sessions.js'

describe('agentSessionState', () => {
  it('uses activity and exact idle/stalled boundaries', () => {
    const startedAt = '2026-10-24T00:00:00.000Z'
    const start = Date.parse(startedAt)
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
    expect(agentSessionState({ ...input, endedAt: startedAt }, start)).toBe(
      'ended'
    )
  })
})

const child = (
  id: string,
  issueId: string,
  startedAt: string,
  result: string | null
): AgentSession =>
  ({
    id,
    issueId,
    startedAt,
    stage: 'implementing',
    outcome: 'completed',
    report:
      result === null
        ? null
        : { id, status: 'final', result, title: '', submittedAt: startedAt },
  }) as AgentSession

describe('unfinishedChildren', () => {
  it('uses the latest direct attempt for each issue', () => {
    const children = [
      child('a', 'one', '2026-01-01', 'partial'),
      child('b', 'one', '2026-01-02', 'completed'),
      child('c', 'two', '2026-01-01', null),
      child('d', 'three', '2026-01-01', 'failed'),
    ]
    expect(
      unfinishedChildren({ children } as AgentSession).map((item) => item.id)
    ).toEqual(['c', 'd'])
  })
})
