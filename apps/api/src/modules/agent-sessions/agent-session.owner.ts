import type { listOwnershipFacts } from './agent-session.repository.js'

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
