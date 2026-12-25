import { describe, expect, it } from 'vitest'
import { unfinishedChildren, agentSessionState, isActiveAgentSession, isFailedLaunch, AGENT_SESSION_ACTIVE_MS, AGENT_SESSION_IDLE_MS, AGENT_PROCESS_STALE_MS, RUNTIME_STATUSES, RUNTIME_AUTHORITIES, type AgentSession } from './agent-sessions.js'

it.each(['command-not-accepted', 'startup-failed'] as const)('recognizes %s as a failed launch', (reason) => {
  expect(isFailedLaunch({
    ended: true, outcome: 'failed', reason, hasServerActivity: true, hasWork: false,
  })).toBe(true)
})

it('counts live workers and orchestrators, but not queued, exited or stale sessions', () => {
  const now = Date.parse('2026-10-24T00:10:00Z')
  const live = {
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    startedAt: new Date(now - 1000).toISOString(),
    lastActivityAt: new Date(now - 1000).toISOString(),
    endedAt: null,
    processStatus: 'running',
    processHeartbeatAt: new Date(now - 1000).toISOString(),
  } as AgentSession
  const sessions = [
    { ...live, identity: { role: 'orchestrator' } },
    { ...live, identity: { role: 'worker' } },
    { ...live, executionStatus: 'queued' },
    { ...live, processStatus: 'exited' },
    {
      ...live,
      processHeartbeatAt: new Date(
        now - AGENT_PROCESS_STALE_MS - 1
      ).toISOString(),
    },
  ] as AgentSession[]
  expect(
    sessions.filter((session) => isActiveAgentSession(session, now))
  ).toHaveLength(2)
})

describe('agentSessionState', () => {
  it('reports a live process with a stale heartbeat as stalled despite recent activity', () => {
    const startedAt = '2026-10-24T00:00:00.000Z'
    const start = Date.parse(startedAt)
    const now = start + AGENT_PROCESS_STALE_MS + 1
    const input = {
      startedAt,
      lastActivityAt: new Date(now - 1000).toISOString(),
      endedAt: null,
      process: { status: 'running' as const, heartbeatAt: startedAt },
    }
    expect(agentSessionState(input, now)).toBe('stalled')
    expect(
      agentSessionState(
        {
          ...input,
          process: {
            status: 'running',
            heartbeatAt: new Date(now - 1000).toISOString(),
          },
        },
        now
      )
    ).toBe('active')
  })
  it('uses activity and exact idle/stalled boundaries when no process binding is present', () => {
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

  it('trusts process lifecycle and heartbeat over MCP activity cadence', () => {
    const startedAt = '2026-10-24T00:00:00.000Z'
    const start = Date.parse(startedAt)
    const base = { startedAt, lastActivityAt: null, endedAt: null }

    expect(AGENT_PROCESS_STALE_MS).toBe(660_000)
    expect(RUNTIME_STATUSES).toContain('lost')
    expect(RUNTIME_AUTHORITIES).toContain('observed')

    // Live process with fresh heartbeat is idle (never stalled) even 20 minutes after last MCP call
    const twentyMinLater = start + 20 * 60_000
    const freshHb = new Date(twentyMinLater - 60_000).toISOString()
    for (const status of ['starting', 'connected', 'running'] as const) {
      expect(
        agentSessionState(
          {
            ...base,
            process: { status, heartbeatAt: freshHb },
          },
          twentyMinLater
        )
      ).toBe('idle')
      expect(
        agentSessionState(
          {
            ...base,
            lastActivityAt: new Date(twentyMinLater - 30_000).toISOString(),
            process: { status, heartbeatAt: freshHb },
          },
          twentyMinLater
        )
      ).toBe('active')
    }

    // A managed worker between two heartbeats, with one beat missed, is not stalled
    expect(
      agentSessionState(
        {
          ...base,
          process: {
            status: 'running',
            heartbeatAt: new Date(twentyMinLater - 10 * 60_000).toISOString(),
          },
        },
        twentyMinLater
      )
    ).toBe('idle')

    // Once heartbeat is >= AGENT_PROCESS_STALE_MS (11 min) old, falls back to lastActivityAt age rule (stalled after 15m)
    const staleHb = new Date(
      twentyMinLater - AGENT_PROCESS_STALE_MS
    ).toISOString()
    expect(
      agentSessionState(
        {
          ...base,
          process: { status: 'running', heartbeatAt: staleHb },
        },
        twentyMinLater
      )
    ).toBe('stalled')

    // Pending or null heartbeatAt falls back to lastActivityAt age rule
    expect(
      agentSessionState(
        {
          ...base,
          process: { status: 'pending', heartbeatAt: freshHb },
        },
        twentyMinLater
      )
    ).toBe('stalled')
    expect(
      agentSessionState(
        {
          ...base,
          process: { status: 'running', heartbeatAt: null },
        },
        twentyMinLater
      )
    ).toBe('stalled')

    // Terminal process statuses always yield ended even before endedAt is populated
    for (const status of [
      'exited',
      'startup_failed',
      'cancelled',
      'lost',
    ] as const) {
      expect(
        agentSessionState(
          {
            ...base,
            process: { status, heartbeatAt: freshHb },
          },
          twentyMinLater
        )
      ).toBe('ended')
    }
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

  it('leaves out refused launches and keeps the attempt before one', () => {
    const refused = (id: string, issueId: string) => ({
      ...child(id, issueId, '2026-01-02', 'failed'),
      launchFailed: true,
    })
    const children = [
      child('a', 'one', '2026-01-01', 'partial'),
      refused('b', 'one'),
      refused('c', 'two'),
    ]
    expect(
      unfinishedChildren({ children } as AgentSession).map((item) => item.id)
    ).toEqual(['a'])
  })
})
