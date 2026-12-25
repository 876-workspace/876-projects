import type { AgentTypeDefinition } from '@876/projects/agent-types'
import { isProjectsApiUnavailable, type AgentSession } from '@876/projects'

import type { DelegationApi } from './delegations.js'

/**
 * Who reads a delegation's own record: its parent, else whoever launched it,
 * else, for an independent launch no session asked for, the launch itself.
 */
export function delegationReader(
  execution: {
    parentExecutionId: string | null
    launchedByExecutionId?: string | null
    sourceRef?: string | null
  },
  executionId: string
): string | null {
  return (
    execution.parentExecutionId ??
    execution.launchedByExecutionId ??
    (execution.sourceRef?.startsWith('delegation:independent:')
      ? executionId
      : null)
  )
}

/** Where a launch sits, decided by its role (D02). */
export type LaunchPlacement =
  /** An orchestrator: top level; the caller, if known, is only recorded. */
  | { kind: 'independent'; launchedBy: string | null }
  | {
      kind: 'parent'
      parentExecutionId: string
      source: 'flag' | 'caller' | 'issue-orchestrator'
    }
  | { kind: 'refused'; message: string; candidates?: string[] }
  | { kind: 'outage'; message: string }

type IssueOrchestrator = { id: string; title: string }
type IssueOrchestrators =
  { ok: true; sessions: IssueOrchestrator[] } | { ok: false; outage: string }

const PARENT_HINT =
  'Pass --parent <id>, or launch from your home machine with --machine <name>.'

/**
 * Places a launch: an orchestrator stands on its own unless `--parent` names
 * one; every other role runs under `--parent`, else its caller, else the one
 * live orchestrator on its Issue. Nothing is ever created to be a parent.
 */
export async function placeLaunch(input: {
  type: Pick<AgentTypeDefinition, 'name' | 'parent'>
  parent?: string
  callerId?: string | null
  brief?: string
  issue?: string
  /** The live orchestrators on the launch's Issue; asked only when needed. */
  issueOrchestrators: () => Promise<IssueOrchestrators>
}): Promise<LaunchPlacement> {
  if (input.parent)
    return { kind: 'parent', parentExecutionId: input.parent, source: 'flag' }
  if (input.type.parent === 'none') {
    // Its own work gives it its own Run, so finalizing the launcher's cannot touch it.
    if (!input.brief && !input.issue)
      return {
        kind: 'refused',
        message: `${/^[aeiou]/i.test(input.type.name) ? 'An' : 'A'} ${input.type.name.toLowerCase()} needs --brief <id> or --issue <key> to stand on its own. To launch it under a session, pass --parent <id>.`,
      }
    return { kind: 'independent', launchedBy: input.callerId ?? null }
  }
  if (input.callerId)
    return {
      kind: 'parent',
      parentExecutionId: input.callerId,
      source: 'caller',
    }
  if (!input.brief && !input.issue)
    return {
      kind: 'refused',
      message: `No calling session was found, and the launch names no Issue or Brief whose orchestrator could be its parent. ${PARENT_HINT}`,
    }
  const found = await input.issueOrchestrators()
  if (!found.ok) return { kind: 'outage', message: found.outage }
  const [only, ...others] = found.sessions
  if (only && others.length === 0)
    return {
      kind: 'parent',
      parentExecutionId: only.id,
      source: 'issue-orchestrator',
    }
  return {
    kind: 'refused',
    candidates: found.sessions.map((session) => session.id),
    message: only
      ? `No calling session was found, and several live orchestrators work on this Issue: ${found.sessions.map((session) => `${session.id} (${session.title})`).join(', ')}. ${PARENT_HINT}`
      : `No calling session was found, and no live orchestrator works on this Issue. ${PARENT_HINT}`,
  }
}

function flattenSessions(sessions: AgentSession[]): AgentSession[] {
  return sessions.flatMap((session) => [
    session,
    ...flattenSessions(session.children ?? []),
  ])
}

/** The live orchestrators on the Issue that `issue` names or `brief` belongs to. */
export async function findIssueOrchestrators(
  api: Pick<DelegationApi, 'organizationId' | 'projects'>,
  target: { brief?: string; issue?: string },
  options: { signal?: AbortSignal } = {}
): Promise<IssueOrchestrators> {
  const failure = (
    error: Parameters<typeof isProjectsApiUnavailable>[0] & { message: string }
  ): IssueOrchestrators =>
    isProjectsApiUnavailable(error)
      ? { ok: false, outage: error.message }
      : { ok: true, sessions: [] }
  let issueId: string | undefined
  if (!target.issue && target.brief) {
    const brief = await api.projects.delivery.briefs.retrieve(
      api.organizationId,
      target.brief,
      options
    )
    if (brief.error) return failure(brief.error)
    if (!brief.data.runId) return { ok: true, sessions: [] }
    const run = await api.projects.delivery.runs.retrieve(
      api.organizationId,
      brief.data.runId,
      options
    )
    if (run.error) return failure(run.error)
    issueId = run.data.issueId
  }
  const listed = await api.projects.agentSessions.list(
    api.organizationId,
    { state: 'live', limit: 200 },
    options
  )
  if (listed.error) return failure(listed.error)
  const wanted = target.issue?.toLowerCase()
  return {
    ok: true,
    sessions: flattenSessions(listed.data.sessions)
      .filter(
        (session) =>
          session.identity.role === 'orchestrator' &&
          (session.state === 'active' || session.state === 'idle') &&
          (issueId
            ? session.issueId === issueId
            : session.issueId.toLowerCase() === wanted ||
              session.issueKey?.toLowerCase() === wanted)
      )
      .map((session) => ({ id: session.id, title: session.title })),
  }
}
