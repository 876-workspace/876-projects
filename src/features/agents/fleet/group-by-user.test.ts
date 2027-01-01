import { describe, expect, it } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { machine } from '@/features/fleet/fleet-fixtures'
import { groupSessionsByUser } from './group-by-user'

const NOW = 1_800_000_000
const iso = (secondsAgo: number) =>
  new Date((NOW - secondsAgo) * 1000).toISOString()

const session = (
  id: string,
  extra: Partial<AgentSession> & { machineId?: string } = {}
): AgentSession => {
  const { machineId, ...rest } = extra
  return {
    id,
    projectId: 'prj_1',
    issueKey: 'PROJ-1',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    endedAt: null,
    startedAt: iso(60),
    lastActivityAt: iso(10),
    runtime: machineId
      ? {
          provider: 'local',
          authority: 'projects',
          accessMode: null,
          machineId,
        }
      : null,
    ...rest,
  } as AgentSession
}
const viewer = { id: 'u_me' }

describe('groupSessionsByUser', () => {
  it('counts live descendants and excludes queued or stale sessions', () => {
    const root = session('root', {
      children: [
        session('worker'),
        session('queued', { executionStatus: 'queued' }),
        session('exited', { processStatus: 'exited' }),
        session('stale', {
          processStatus: 'running',
          processHeartbeatAt: iso(661),
        }),
      ],
    })
    expect(
      groupSessionsByUser([root], [], viewer, 'organization', NOW)[0]?.running
    ).toBe(2)
  })
  it('puts sessions with no recorded user under the viewer, then project, then machine', () => {
    const groups = groupSessionsByUser(
      [
        session('a', { machineId: 'm1' }),
        session('b', {
          machineId: 'm1',
          projectId: 'prj_2',
          issueKey: 'OPS-4',
        }),
        session('no-issue', { machineId: 'm1', issueKey: null }),
      ],
      [machine({ id: 'm1', label: 'worker-1' })],
      viewer,
      'organization',
      NOW
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ userId: 'u_me', label: 'Me', isMe: true })
    expect(groups[0]!.projects.map((project) => project.label)).toEqual([
      'OPS',
      'PROJ',
    ])
    expect(groups[0]!.projects[0]!.machines[0]!.label).toBe('worker-1')
    expect(groups[0]!.projects[1]!.machines[0]!.sessions).toHaveLength(2)
  })

  it('names a project, and never shows its raw id', () => {
    const label = (names?: Record<string, string>) =>
      groupSessionsByUser(
        [session('a', { issueKey: null })],
        [],
        viewer,
        'me',
        NOW,
        names
      )[0]!.projects[0]!.label
    expect(label({ prj_1: 'Example project' })).toBe('Example project')
    expect(label()).toBeNull()
  })

  it('shows only the viewer in Me scope and puts others after the viewer in Organization scope', () => {
    const sessions = [
      session('a', { userId: 'u_other', userName: 'Sam' }),
      session('b', { userId: 'u_me' }),
    ]
    expect(
      groupSessionsByUser(sessions, [], viewer, 'me', NOW).map((g) => g.label)
    ).toEqual(['Me'])
    expect(
      groupSessionsByUser(sessions, [], viewer, 'organization', NOW).map(
        (g) => g.label
      )
    ).toEqual(['Me', 'Sam'])
  })

  it('counts a stalled session as stalled, never running', () => {
    const [group] = groupSessionsByUser(
      [
        session('live'),
        session('stalled', { lastActivityAt: iso(3 * 3600) }),
        session('over', { endedAt: iso(5) }),
      ],
      [],
      viewer,
      'me',
      NOW
    )
    expect(group).toMatchObject({ running: 1, stalled: 1 })
  })
})
