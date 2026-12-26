import { describe, expect, it } from 'vitest'
import { formatLiveLines, toLiveView } from './live-view.js'
import type { AgentSession } from './types/agent-sessions.js'

const now = Date.parse('2026-12-20T15:11:00.000Z')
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
      typeName: null,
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
const ended = {
  state: 'ended',
  endedAt: '2026-12-20T15:05:00.000Z',
} as const
const ids = (rows: { executionId: string }[]) =>
  rows.map((row) => row.executionId)

describe('toLiveView', () => {
  const tree = [
    session('orch-1', {}, [
      session('w-1', {
        parentId: 'orch-1',
        assignment: { task: null, brief: { id: 'brf', title: 'Parser' } },
      }),
      session('w-2', { parentId: 'orch-1' }),
      session('w-ended', { parentId: 'orch-1', ...ended }),
    ]),
    session('orch-2', { userId: 'user_other', userName: 'Other' }, [
      session('w-3', { parentId: 'orch-2', userId: 'user_other' }),
    ]),
    session('orch-ended', ended),
  ]

  it('returns one row per running orchestrator with its running workers and nothing else', () => {
    const rows = toLiveView(tree, { userId: 'user_me' }, { scope: 'team', now })
    expect(ids(rows)).toEqual(['orch-1', 'orch-2'])
    expect(ids(rows[0]!.workers)).toEqual(['w-1', 'w-2'])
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

  it('keeps a running worker whose orchestrator has ended', () => {
    const rows = toLiveView(
      [session('orch', ended, [session('w', { parentId: 'orch' })])],
      { userId: null },
      { now }
    )
    expect(rows).toMatchObject([
      { executionId: 'w', role: 'worker', parentId: 'orch' },
    ])
  })

  it('does not treat an agent with no recorded owner as the viewer', () => {
    const unowned = [session('orch', { userId: null })]
    const member = { userId: 'user_me' }
    expect(toLiveView(unowned, member, { now })).toEqual([])
    const [row] = toLiveView(unowned, member, { scope: 'team', now })
    expect(row).not.toHaveProperty('machineId')
    expect(row).not.toHaveProperty('account')
    expect(row).not.toHaveProperty('runtime')
  })

  it("hides another member's machine, account and runtime unless the viewer is an admin", () => {
    const member = toLiveView(
      tree,
      { userId: 'user_me' },
      { scope: 'team', now }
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
      { scope: 'team', now }
    )[1]!
    expect(admin.machineId).toBe('mach_hz')
  })

  it('keeps only orchestrators running on the requested machine', () => {
    const on = (machineId: string) => ({
      provider: 'rex',
      authority: 'projects',
      accessMode: null,
      machineId,
    })
    const elsewhere = [
      session('orch-a', { runtime: null }, [
        session('w-a', { parentId: 'orch-a', runtime: on('mach_power') }),
      ]),
      session('orch-b', { runtime: on('mach_hz') }),
    ]
    expect(
      ids(
        toLiveView(
          elsewhere,
          { userId: null },
          { machineId: 'mach_power', now }
        )
      )
    ).toEqual(['orch-a'])
  })

  it('prints workers indented under their orchestrator', () => {
    const rows = toLiveView([tree[0]!], { userId: null }, { now })
    expect(formatLiveLines(rows).slice(0, 2)).toEqual([
      'orchestrator orch-1 active PROJ-1 [claude-code, claude-opus-5-5, high, by Me, account claude4, on mach_hz, process]',
      '  worker w-1 active PROJ-1 [claude-code, claude-opus-5-5, high, by Me, account claude4, on mach_hz, process]',
    ])
  })
})
