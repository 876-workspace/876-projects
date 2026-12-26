import { isActiveAgentSession } from './types/agent-sessions.js'
import type { AgentSession } from './types/agent-sessions.js'
import type { LiveScope } from './types/live-records.js'

export type { LiveScope }

/** Who reads the live view: `null` is a service credential acting for no person. */
export interface LiveViewer {
  userId: string | null
  /** Organization admins see every row's machine, account and runtime. */
  admin?: boolean
}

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
  userId: string | null
  userName: string | null
  /** Workers only. */
  parentId?: string
  brief?: { id: string; title: string } | null
  /** Machine, account and runtime: for the viewer's own agents, admins and service credentials. */
  machineId?: string | null
  account?: string | null
  runtime?: {
    provider: string
    pid: number | null
    ref: string | null
  } | null
  workers: LiveAgent[]
}

export interface LiveViewOptions {
  scope?: LiveScope
  /** Keep only orchestrators with themselves or a worker on this machine id. */
  machineId?: string
  /** The moment liveness is judged at, in milliseconds. */
  now?: number
}

/**
 * The live view's one projection: running orchestrators with their running
 * workers nested under them, and nothing else (no ended sessions, attempts,
 * plan steps or milestones). An agent with no recorded owner is nobody's own.
 */
export function toLiveView(
  sessions: readonly AgentSession[],
  viewer: LiveViewer,
  options: LiveViewOptions = {}
): LiveAgent[] {
  const scope = options.scope ?? 'mine'
  const now = options.now ?? Date.now()
  const ownedByViewer = (session: { userId?: string | null }) =>
    viewer.userId === null || session.userId === viewer.userId
  const seesDetail = (session: AgentSession) =>
    viewer.admin === true || ownedByViewer(session)
  const row = (session: AgentSession, workers: LiveAgent[]): LiveAgent => {
    const metadata = session.runtime?.metadata
    const ref =
      session.runtime?.threadRef ??
      session.runtime?.runRef ??
      (typeof metadata?.rexRef === 'string' ? metadata.rexRef : null)
    return {
      executionId: session.id,
      role:
        session.parentId === null || session.identity.role === 'orchestrator'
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
      userId: session.userId ?? null,
      userName: session.userName ?? null,
      ...(session.parentId !== null
        ? {
            parentId: session.parentId,
            brief: session.assignment?.brief
              ? {
                  id: session.assignment.brief.id,
                  title: session.assignment.brief.title,
                }
              : null,
          }
        : {}),
      ...(seesDetail(session)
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
      workers,
    }
  }
  // A session that is not running gives its place to its running workers, so
  // none is lost under an ended parent. One that has not ended stays to carry
  // them.
  const rows = (session: AgentSession): LiveAgent[] => {
    const workers = (session.children ?? []).flatMap(rows)
    return isActiveAgentSession(session, now) ||
      (session.state !== 'ended' && workers.length > 0)
      ? [row(session, workers)]
      : workers
  }
  const onMachine = (agent: LiveAgent): boolean =>
    agent.machineId === options.machineId || agent.workers.some(onMachine)
  return sessions
    .flatMap(rows)
    .filter((agent) => scope === 'team' || ownedByViewer(agent))
    .filter((agent) => !options.machineId || onMachine(agent))
}

/** The rows as compact text: one line per agent, workers indented. */
export function formatLiveLines(
  agents: readonly LiveAgent[],
  depth = 0
): string[] {
  return agents.flatMap((agent) => {
    const runs = [
      agent.harness ?? 'unknown harness',
      agent.model,
      agent.effort,
      agent.userName ? `by ${agent.userName}` : null,
      agent.account ? `account ${agent.account}` : null,
      agent.machineId ? `on ${agent.machineId}` : null,
      agent.runtime?.provider,
    ].filter(Boolean)
    const work = agent.issueKey ?? agent.brief?.title ?? agent.title
    return [
      `${'  '.repeat(depth)}${agent.role} ${agent.executionId} ${agent.state} ${work} [${runs.join(', ')}]`,
      ...formatLiveLines(agent.workers, depth + 1),
    ]
  })
}
