import {
  toLiveView,
  type AgentSession,
  type LiveAgent,
  type LiveViewer,
  type LiveViewOptions,
} from '@876/projects'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import { ownerOf, type OwnershipFacts } from './agent-session.owner.js'
import * as repository from './agent-session.repository.js'
import { list } from './agent-session.service.js'

const log = getLogger('agent-sessions')

/** Adds each session's owner and account, which a session list leaves out. */
function withOwners(
  sessions: readonly AgentSession[],
  facts: ReadonlyMap<string, OwnershipFacts>,
  parentOwner: string | null = null
): AgentSession[] {
  return sessions.map((session) => {
    const found = facts.get(session.id)
    const userId = found ? ownerOf(found, parentOwner) : null
    const account =
      found?.runtimeBinding?.account ??
      found?.issueClaims.find((item) => item.accountLabel)?.accountLabel ??
      null
    return {
      ...session,
      userId,
      userName:
        found?.issueClaims.find(
          (item) => item.ownerName && item.ownerUserId === userId
        )?.ownerName ?? null,
      ...(session.runtime ? { runtime: { ...session.runtime, account } } : {}),
      children: withOwners(session.children ?? [], facts, userId),
    }
  })
}

const flatten = <T extends { children?: T[] }>(nodes: readonly T[]): T[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children ?? [])])

/** Whose name is asked for, with the workers under them. */
type Named = Pick<LiveAgent, 'userId' | 'userName'> & {
  workers: readonly Named[]
}

const everyAgent = (agents: readonly Named[]): Named[] =>
  agents.flatMap((agent) => [agent, ...everyAgent(agent.workers)])

/** Names the owners no claim named. The view still answers when Core does not. */
export async function nameOwners(
  organizationId: string,
  agents: readonly Named[]
) {
  const unnamed = everyAgent(agents).filter(
    (agent) => agent.userId && !agent.userName
  )
  if (!unnamed.length) return
  try {
    const members = await providers.identity
      .createHostWorkspaceClient()
      .members.list(organizationId)
    if (members.error) return
    const names = new Map(
      members.data.data.map((person) => [
        person.user_id,
        [person.first_name, person.last_name].filter(Boolean).join(' ').trim(),
      ])
    )
    for (const agent of unnamed)
      agent.userName = names.get(agent.userId!) || null
  } catch (error) {
    log.warn(
      { error_name: error instanceof Error ? error.name : typeof error },
      'agent-session-live-names-unavailable'
    )
  }
}

/**
 * The live view: the running tree as orchestrators and their workers, in the
 * standard list shape. Fields the viewer may not see are not in the answer.
 */
export async function live(
  organizationId: string,
  viewer: LiveViewer,
  options: LiveViewOptions = {},
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<{ object: 'list'; data: LiveAgent[] }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const listed = await list(organizationId, {}, readableProjectIds, {
    everyRoot: true,
  })
  if (listed.error !== null) return { data: null, error: listed.error }
  const facts = await repository.listOwnershipFacts(
    tenant.data.id,
    flatten(listed.data.sessions).map((session) => session.id)
  )
  const data = toLiveView(
    withOwners(
      listed.data.sessions,
      new Map(facts.map((item) => [item.id, item]))
    ),
    viewer,
    options
  )
  await nameOwners(organizationId, data)
  return { data: { object: 'list', data }, error: null }
}
