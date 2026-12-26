import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import type { listOwnershipFacts } from './agent-session.repository.js'

const log = getLogger('agent-sessions')

export type OwnershipFacts = Awaited<
  ReturnType<typeof listOwnershipFacts>
>[number]

/**
 * The person a session works for, from the strongest record that names one: its
 * Issue claim, its orchestrator, then the private machine it runs on. A Run's
 * creator is not used: another member can start a session on that Run.
 */
export function ownerOf(
  facts: OwnershipFacts,
  parentOwner: string | null
): string | null {
  const claim = facts.issueClaims.find((item) => item.ownerUserId)
  const machine = facts.runtimeBinding?.machine
  return (
    claim?.ownerUserId ??
    parentOwner ??
    (machine?.visibility === 'private' ? machine.ownerUserId : null)
  )
}

/** Names the owners no claim named. The read still answers when Core does not. */
export async function nameOwners(
  organizationId: string,
  people: readonly { userId: string; userName: string | null }[]
) {
  const unnamed = people.filter((person) => !person.userName)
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
    for (const person of unnamed)
      person.userName = names.get(person.userId) || null
  } catch (error) {
    log.warn(
      { error_name: error instanceof Error ? error.name : typeof error },
      'agent-session-live-names-unavailable'
    )
  }
}
