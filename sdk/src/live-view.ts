import type { AgentSession } from './types/agent-sessions.js'

/** Who reads the live view: `null` is a service credential acting for no person. */
export interface LiveViewer {
  userId: string | null
  /** Organization admins see every row's machine, account and runtime. */
  admin?: boolean
}

export type LiveScope = 'mine' | 'team'

/** One running agent in the live view; workers nest under their orchestrator. */
export interface LiveAgent {
  executionId: string
  role: 'orchestrator' | 'worker'
  issueKey: string | null
  title: string
  harness: string | null
  model: string | null
  effort: string | null
  state: AgentSession['state']
  startedAt: string
  lastHeartbeatAt: string | null
  /** Who started it, when the server knows. */
  userName: string | null
  /** Workers only. */
  parentId?: string
  brief?: { id: string; title: string } | null
  /** Machine, account and runtime: for the viewer's own agents, admins and service credentials. */
  machineId?: string | null
  account?: string | null
  runtime?: { provider: string; pid: number | null; ref: string | null } | null
  workers: LiveAgent[]
}

export interface LiveViewOptions {
  scope?: LiveScope
  /** Keep only orchestrators with themselves or a worker on this machine id. */
  machineId?: string
}

/** Unended and current; a replaced copy stays only while a worker under it runs. */
const running = (session: AgentSession): boolean =>
  session.state !== 'ended' &&
  (!session.replacedBy || (session.children ?? []).some(running))

/**
 * The live view's one projection: running orchestrators with their running
 * workers nested under them, and nothing else (no ended sessions, attempts,
 * plan steps or milestones). The web page, the CLI and MCP all read it.
 */
export function toLiveView(
  sessions: readonly AgentSession[],
  viewer: LiveViewer,
  options: LiveViewOptions = {}
): LiveAgent[] {
  const scope = options.scope ?? 'mine'
  const ownedByViewer = (session: AgentSession) =>
    viewer.userId === null ||
    session.userId == null ||
    session.userId === viewer.userId
  // Detail fails closed: a session with no known owner is nobody's own.
  const seesDetail = (session: AgentSession) =>
    viewer.userId === null ||
    viewer.admin === true ||
    session.userId === viewer.userId
  const row = (session: AgentSession, parentId: string | null): LiveAgent => {
    const detail = seesDetail(session)
    const metadata = session.runtime?.metadata as
      { rexRef?: unknown; blockRef?: unknown } | null | undefined
    const ref =
      session.runtime?.threadRef ??
      session.runtime?.runRef ??
      (typeof metadata?.rexRef === 'string' ? metadata.rexRef : null)
    return {
      executionId: session.id,
      role:
        parentId === null || session.identity.role === 'orchestrator'
          ? 'orchestrator'
          : 'worker',
      issueKey: session.issueKey,
      title: session.title,
      harness: session.identity.harness.value,
      model: session.identity.model.value,
      effort: session.identity.reasoningEffort.value,
      state: session.state,
      startedAt: session.startedAt,
      lastHeartbeatAt: session.processHeartbeatAt ?? session.lastActivityAt,
      userName: session.userName ?? null,
      ...(parentId !== null
        ? {
            parentId,
            brief: session.assignment?.brief
              ? {
                  id: session.assignment.brief.id,
                  title: session.assignment.brief.title,
                }
              : null,
          }
        : {}),
      ...(detail
        ? {
            machineId: session.runtime?.machineId ?? null,
            account: session.runtime?.account ?? null,
            runtime: session.runtime
              ? {
                  provider: session.runtime.provider,
                  pid: session.runtime.pid ?? null,
                  ref,
                }
              : null,
          }
        : {}),
      workers: (session.children ?? [])
        .filter(running)
        .map((child) => row(child, session.id)),
    }
  }
  const onMachine = (agent: LiveAgent): boolean =>
    agent.machineId === options.machineId || agent.workers.some(onMachine)
  return sessions
    .filter(running)
    .filter((session) => scope === 'team' || ownedByViewer(session))
    .map((session) => row(session, null))
    .filter((agent) => !options.machineId || onMachine(agent))
}
