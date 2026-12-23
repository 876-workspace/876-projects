import type { AgentSession } from '@876/projects'

/** What a caller that only needs a session's state may read from the answer. */
export type AgentSessionState = Pick<
  AgentSession,
  | 'id'
  | 'runId'
  | 'parentId'
  | 'state'
  | 'endedAt'
  | 'processStatus'
  | 'processAuthority'
  | 'runtime'
  | 'nativeRef'
  | 'identity'
  | 'report'
  | 'children'
>

type Retrieve<O, R> = {
  retrieve(organizationId: string, id: string, options?: O): Promise<R>
}

/**
 * The one place that reads a session for its state (open or ended, run, parent,
 * identity, children). It uses the whole-session route today; point it at a
 * smaller route here and every state-only caller follows.
 */
export function readSessionState<O, R>(
  agentSessions: Retrieve<O, R>,
  organizationId: string,
  id: string,
  options?: O
): Promise<R> {
  return options === undefined
    ? agentSessions.retrieve(organizationId, id)
    : agentSessions.retrieve(organizationId, id, options)
}
