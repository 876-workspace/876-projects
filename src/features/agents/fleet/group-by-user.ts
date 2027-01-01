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
  id: string
  /** The project's name, else its Issue key prefix (`PROJ`); never the raw id. */
  label: string | null
  machines: MachineGroup[]
}

export type UserGroup = {
  userId: string
  label: string
  /** Known for the viewer only; others show their initials. */
  avatar: string | null
  isMe: boolean
  /** Active or idle with a confirmed process; stalled and ended sessions are not running. */
  running: number
  stalled: number
  projects: ProjectGroup[]
}

function issueKeyPrefix(session: AgentSession): string | null {
  return (
    session.issueKey?.match(/^([A-Za-z][A-Za-z0-9]*)-\d+$/)?.[1] ??
    session.children?.map(issueKeyPrefix).find(Boolean) ??
    null
  )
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
  viewer: { id: string; name?: string | null; avatar?: string | null },
  scope: LiveViewScope,
  now: number,
  projectNames: Readonly<Record<string, string>> = {}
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
      byProject.set(session.projectId, [
        ...(byProject.get(session.projectId) ?? []),
        session,
      ])
    const states = list.map((session) => agentSessionState(session, now * 1000))
    return {
      userId,
      isMe,
      label: isMe ? (viewer.name ?? 'Me') : (named ?? 'Teammate'),
      avatar: isMe ? (viewer.avatar ?? null) : null,
      running: list.reduce(function count(total, session): number {
        return (
          total +
          Number(isActiveAgentSession(session, now * 1000)) +
          (session.children ?? []).reduce(count, 0)
        )
      }, 0),
      stalled: states.filter((state) => state === 'stalled').length,
      projects: [...byProject.entries()]
        .map(([id, items]) => ({
          id,
          label:
            projectNames[id] ?? items.map(issueKeyPrefix).find(Boolean) ?? null,
          machines: groupSessionsByMachine(items, machines),
        }))
        .sort((a, b) => (a.label ?? a.id).localeCompare(b.label ?? b.id)),
    }
  })
  return groups.sort((a, b) => Number(b.isMe) - Number(a.isMe))
}
