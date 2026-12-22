import { describe, expect, it } from 'vitest'
import { toLiveView } from './live-view.js'
import type { AgentSession } from './types/agent-sessions.js'

const field = (value: string | null) => ({
  value,
  source: value ? ('observed' as const) : null,
})
function session(
  id: string,
  extra: Partial<AgentSession> = {},
  children: AgentSession[] = []
): AgentSession {
  return {
    id,
    rootId: id,
    parentId: null,
    depth: 0,
    projectId: 'prj',
    userId: 'user_me',
    userName: 'Me',
    issueId: 'iss',
    issueKey: 'PROJ-1',
    runId: 'run',
    goalId: null,
    title: `Work ${id}`,
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: field('claude-code'),
      harnessVersion: field(null),
      model: field('claude-opus-5-5'),
      reasoningEffort: field('high'),
      role: null,
    },
    runtime: {
      provider: 'process',
      authority: 'projects',
      accessMode: null,
      machineId: 'mach_hz',
      pid: 42,
      account: 'claude4',
    },
    runSteps: [{ id: 'step' }] as never,
    attempts: [{ number: 1 }] as never,
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: '2026-12-20T15:00:00.000Z',
    lastActivityAt: '2026-12-20T15:10:00.000Z',
    endedAt: null,
    children,
    ...extra,
  }
}

describe('toLiveView', () => {
  const tree = [
    session('orch-1', {}, [
      session('w-1', {
        parentId: 'orch-1',
        assignment: { task: null, brief: { id: 'brf', title: 'Parser' } },
      }),
      session('w-2', { parentId: 'orch-1' }),
      session('w-ended', { parentId: 'orch-1', state: 'ended' }),
    ]),
    session('orch-2', { userId: 'user_other', userName: 'Other' }, [
      session('w-3', { parentId: 'orch-2', userId: 'user_other' }),
    ]),
    session('orch-ended', { state: 'ended' }),
  ]

  it('returns one row per running orchestrator with its running workers and nothing else', () => {
    const rows = toLiveView(tree, { userId: 'user_me' }, { scope: 'team' })
    expect(rows.map((row) => row.executionId)).toEqual(['orch-1', 'orch-2'])
    expect(rows[0]?.workers.map((worker) => worker.executionId)).toEqual([
      'w-1',
      'w-2',
    ])
    expect(rows[0]?.workers[0]).toMatchObject({
      role: 'worker',
      parentId: 'orch-1',
      brief: { id: 'brf', title: 'Parser' },
    })
    expect(rows[0]).toMatchObject({
      role: 'orchestrator',
      harness: 'claude-code',
      model: 'claude-opus-5-5',
      effort: 'high',
      machineId: 'mach_hz',
      account: 'claude4',
      runtime: { provider: 'process', pid: 42, ref: null },
    })
    expect(rows[0]).not.toHaveProperty('runSteps')
    expect(rows[0]).not.toHaveProperty('attempts')
  })

  it('lists only my orchestrators by default', () => {
    expect(
      toLiveView(tree, { userId: 'user_me' }).map((row) => row.executionId)
    ).toEqual(['orch-1'])
  })

  it("hides another member's machine, account and runtime unless the viewer is an admin", () => {
    const member = toLiveView(
      tree,
      { userId: 'user_me' },
      { scope: 'team' }
    )[1]!
    expect(member).not.toHaveProperty('machineId')
    expect(member).not.toHaveProperty('account')
    expect(member).not.toHaveProperty('runtime')
    expect(member).toMatchObject({
      userName: 'Other',
      harness: 'claude-code',
      state: 'active',
    })
    const admin = toLiveView(
      tree,
      { userId: 'user_me', admin: true },
      { scope: 'team' }
    )[1]!
    expect(admin.machineId).toBe('mach_hz')
  })

  it("hides machine, account and runtime when a session's owner is unknown", () => {
    const unattributed = [session('orch-unknown', { userId: null })]
    const member = toLiveView(
      unattributed,
      { userId: 'user_me' },
      { scope: 'team' }
    )[0]!
    expect(member).not.toHaveProperty('machineId')
    expect(member).not.toHaveProperty('account')
    expect(member).not.toHaveProperty('runtime')
    const service = toLiveView(unattributed, { userId: null })[0]!
    expect(service.machineId).toBe('mach_hz')
  })

  it('keeps a replaced orchestrator that still has a running worker', () => {
    const replaced = [
      session('earlier', { replacedBy: 'current', state: 'idle' }, [
        session('w-live', { parentId: 'earlier' }),
      ]),
      session('leftover', { replacedBy: 'current', state: 'idle' }),
      session('current'),
    ]
    const rows = toLiveView(replaced, { userId: 'user_me' })
    expect(rows.map((row) => row.executionId)).toEqual(['earlier', 'current'])
    expect(rows[0]?.workers.map((worker) => worker.executionId)).toEqual([
      'w-live',
    ])
  })

  it('keeps only orchestrators running on the requested machine', () => {
    const elsewhere = [
      session('orch-a', { runtime: null }, [
        session('w-a', {
          parentId: 'orch-a',
          runtime: {
            provider: 'rex',
            authority: 'projects',
            accessMode: null,
            machineId: 'mach_power',
          },
        }),
      ]),
      session('orch-b', {
        runtime: {
          provider: 'process',
          authority: 'projects',
          accessMode: null,
          machineId: 'mach_hz',
        },
      }),
    ]
    expect(
      toLiveView(elsewhere, { userId: null }, { machineId: 'mach_power' }).map(
        (row) => row.executionId
      )
    ).toEqual(['orch-a'])
  })
})
