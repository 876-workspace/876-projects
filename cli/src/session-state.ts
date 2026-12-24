import type { AgentSessionStatus } from '@876/projects'

/** Sessions whose last answer is kept, so a long-lived process stays small. */
const MAX_KNOWN_SESSIONS = 200

/**
 * The last status read of each session. Sending it with the next read lets the
 * API answer an unchanged session with an empty 304.
 */
export type KnownStatuses = {
  get(id: string): AgentSessionStatus | undefined
  keep(id: string, status: AgentSessionStatus): void
}

export function createKnownStatuses(limit = MAX_KNOWN_SESSIONS): KnownStatuses {
  const statuses = new Map<string, AgentSessionStatus>()
  return {
    get: (id) => statuses.get(id),
    keep(id, status) {
      // Re-inserting moves the session to the end, so the oldest read goes first.
      statuses.delete(id)
      statuses.set(id, status)
      for (const oldest of statuses.keys()) {
        if (statuses.size <= limit) break
        statuses.delete(oldest)
      }
    },
  }
}

type StatusReadOptions = {
  signal?: AbortSignal | undefined
  known?: AgentSessionStatus | undefined
}

type StatusReader<R> = {
  retrieveStatus(
    organizationId: string,
    id: string,
    options: StatusReadOptions
  ): Promise<R>
}

/** One memory per SDK client: a client reads as one principal only. */
const knownByClient = new WeakMap<object, KnownStatuses>()

/**
 * The one place that reads a session only for its state: open or ended, Run,
 * parent, identity, process. It never returns the report, the children or the
 * history; a caller that needs those reads the whole session.
 *
 * `known` replaces the memory of this process, for a caller that keeps the
 * last answer itself.
 */
export async function readSessionState<
  R extends { data: AgentSessionStatus | null },
>(
  agentSessions: StatusReader<R>,
  organizationId: string,
  id: string,
  options?: StatusReadOptions
): Promise<R> {
  const statuses = knownByClient.get(agentSessions) ?? createKnownStatuses()
  knownByClient.set(agentSessions, statuses)
  const key = `${organizationId}:${id}`
  const known = options?.known ?? statuses.get(key)
  const result = await agentSessions.retrieveStatus(organizationId, id, {
    ...options,
    ...(known ? { known } : {}),
  })
  if (result.data) statuses.keep(key, result.data)
  return result
}
