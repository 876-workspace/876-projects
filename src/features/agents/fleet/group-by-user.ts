import {
  agentSessionState,
  isActiveAgentSession,
  type AgentSession,
  type Machine,
} from '@876/projects/contracts'
import { groupSessionsByRun } from '../presence/adapter'
import { groupSessionsByMachine, type MachineGroup } from './group-by-machine'

export type LiveViewScope = 'me' | 'organization'

export type ProjectGroup = {
  /** Issue key prefix (`PROJ`), else the project id. */
  key: string
  machines: MachineGroup[]
}

export type UserGroup = {
  userId: string
  label: string
  isMe: boolean
  /** Active or idle with a confirmed process; stalled and ended sessions are not running. */
  running: number
  stalled: number
  projects: ProjectGroup[]
}

export function projectKeyOf(session: AgentSession): string {
  const prefix = session.issueKey?.match(/^([A-Za-z][A-Za-z0-9]*)-\d+$/)?.[1]
  return prefix ?? session.projectId
}

/**
 * Groups lead sessions by the person who started them, then project, then
 * machine. A session with no recorded user belongs to the viewer: the server
 * returns only what the viewer may see, and today that is their own.
 * Scope `me` keeps only the viewer's group.
 */
export function groupSessionsByUser(
  sessions: readonly AgentSession[],
  machines: readonly Machine[],
  viewer: { id: string; name?: string | null },
  scope: LiveViewScope,
  now: number
): UserGroup[] {
  const byUser = new Map<string, AgentSession[]>()
  for (const session of sessions) {
    const id = session.userId ?? viewer.id
    if (scope === 'me' && id !== viewer.id) continue
    byUser.set(id, [...(byUser.get(id) ?? []), session])
  }
  const groups: UserGroup[] = [...byUser.entries()].map(([userId, list]) => {
    const isMe = userId === viewer.id
    const named = list.find((session) => session.userName)?.userName
    // Counts stay per session; cards are one per Run.
    const byProject = new Map<string, AgentSession[]>()
    for (const session of groupSessionsByRun(list, now, viewer.id))
      byProject.set(projectKeyOf(session), [
        ...(byProject.get(projectKeyOf(session)) ?? []),
        session,
      ])
    const states = list.map((session) => agentSessionState(session, now * 1000))
    return {
      userId,
      isMe,
      label: isMe ? 'Me' : (named ?? 'Teammate'),
      running: list.reduce(function count(total, session): number {
        return (
          total +
          Number(isActiveAgentSession(session, now * 1000)) +
          (session.children ?? []).reduce(count, 0)
        )
      }, 0),
      stalled: states.filter((state) => state === 'stalled').length,
      projects: [...byProject.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, items]) => ({
          key,
          machines: groupSessionsByMachine(items, machines),
        })),
    }
  })
  return groups.sort((a, b) => Number(b.isMe) - Number(a.isMe))
}
