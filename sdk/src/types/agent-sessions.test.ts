import { describe, expect, it } from 'vitest'
import {
  unfinishedChildren,
  agentSessionState,
  isActiveAgentSession,
  isFailedLaunch,
  AGENT_SESSION_ACTIVE_MS,
  AGENT_SESSION_IDLE_MS,
  AGENT_PROCESS_STALE_MS,
  AGENT_PROCESS_LOST_MS,
  RUNTIME_STATUSES,
  RUNTIME_AUTHORITIES,
  type AgentSession,
  type AgentSessionRuntime,
} from './agent-sessions.js'
import {
  RECOVERY_REPORT_CONTRACT_DESCRIPTION,
  reportContract,
  reportContractSchema,
} from '../brief-kind.js'
import { RECOVERY_REPORT_SECTIONS } from '../guidance/contracts.js'
import { AGENT_END_REASONS, END_REASON_COPY } from '../agent-end-reason.js'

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

    expect(AGENT_PROCESS_STALE_MS).toBe(180_000)
    expect(AGENT_PROCESS_LOST_MS).toBe(600_000)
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

    // Once heartbeat is >= AGENT_PROCESS_STALE_MS (180s) old, falls back to lastActivityAt age rule (stalled after 15m)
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

  it('exposes recovery report contract and max-runtime / lost end reasons', () => {
    expect(RECOVERY_REPORT_CONTRACT_DESCRIPTION).toBe(
      'Written by 876 when a worker ends without a report. It records what 876 observed (exit cause, changed paths, scope) and never proves that a check passed.'
    )
    expect(reportContract('recovery')).toEqual({
      kind: 'recovery',
      template: 'recovery',
      sections: RECOVERY_REPORT_SECTIONS.map((s) => ({
        ...s,
        synonyms: [...s.synonyms],
      })),
      description: RECOVERY_REPORT_CONTRACT_DESCRIPTION,
      artifactType: null,
    })
    expect(reportContractSchema.parse(reportContract('recovery')).kind).toBe(
      'recovery'
    )
    expect(AGENT_END_REASONS).toContain('max-runtime')
    expect(AGENT_END_REASONS).toContain('lost')
    expect(END_REASON_COPY['max-runtime'].label).toBe(
      'Stopped: max runtime reached'
    )
    expect(END_REASON_COPY.lost.label).toBe('Stopped: process lost')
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

  it('supports runtimeSummary alongside existing binding metadata on AgentSession', () => {
    const runtimeSummary: AgentSessionRuntime = {
      source: 'stream',
      observerHealth: 'healthy',
      openTurnStartedAt: '2026-10-24T00:00:00.000Z',
      currentTool: {
        name: 'Edit',
        category: 'editing',
        startedAt: '2026-10-24T00:01:00.000Z',
      },
      filesTouched: { count: 1, recent: ['sdk/src/types/agent-sessions.ts'] },
      tokens: { in: 100, out: 25, cached: 5 },
      lastActivityAt: '2026-10-24T00:02:00.000Z',
      waiting: {
        reason: 'approval',
        since: '2026-10-24T00:02:00.000Z',
        detail: 'Bash',
      },
      endClass: null,
    }
    const session = {
      id: 's1',
      runtime: { provider: 'daemon', authority: 'projects', accessMode: null },
      runtimeSummary,
    } as AgentSession
    expect(session.runtime?.provider).toBe('daemon')
    expect(session.runtimeSummary?.source).toBe('stream')
  })
})
