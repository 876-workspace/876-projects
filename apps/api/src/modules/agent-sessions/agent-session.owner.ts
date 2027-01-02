import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { LOCAL_OPERATOR_USER_ID } from '../../providers/identity/local-service.js'
import { providers } from '../../providers/index.js'
import type {
  listOwnershipFacts,
  sessionLine,
} from './agent-session.repository.js'

const log = getLogger('agent-sessions')

export type OwnershipFacts = Awaited<
  ReturnType<typeof listOwnershipFacts>
>[number]

/**
 * The person a session works for: the one stored with it, else the strongest
 * record that names one (its Issue claim, its orchestrator, then the private
 * machine it runs on). A Run's creator is not used: another member can start a
 * session on that Run.
 */
export function ownerOf(
  facts: OwnershipFacts,
  parentOwner: string | null
): string | null {
  const claim = facts.issueClaims.find((item) => item.ownerUserId)
  const machine = facts.runtimeBinding?.machine
  return (
    person(facts.personUserId) ??
    claim?.ownerUserId ??
    parentOwner ??
    (machine?.visibility === 'private' ? machine.ownerUserId : null)
  )
}

/** The installation's own key owns what it enrolled for everybody. */
export const person = (userId: string | null | undefined): string | null =>
  userId && userId !== LOCAL_OPERATOR_USER_ID ? userId : null

/** What a request proves about whose a session is that it starts. */
export type PersonProof = {
  /** From a verified user session, never from a header. */
  verifiedUserId: string | null
  /** The owner of the private machine whose own token the request carries. */
  privateMachineOwnerUserId: string | null
  /**
   * The member a first-party service credential names, checked against the
   * directory. Stated, not proven, and never a delegated worker's word.
   */
  statedUserId: string | null
}

export const NO_PERSON_PROOF: PersonProof = {
  verifiedUserId: null,
  privateMachineOwnerUserId: null,
  statedUserId: null,
}

/**
 * The person a session is stored with, the first that names one. Every place
 * that creates an Execution asks this, and so does a later call about a session
 * without a person. A stored person is never changed.
 */
export async function personOfNewSession(
  input: PersonProof & {
    /** Whether a session launched this one. */
    hasParent: boolean
    /** The launching or parent session. */
    parentPersonUserId: string | null
  }
): Promise<string | null> {
  return (
    person(input.verifiedUserId) ??
    person(input.parentPersonUserId) ??
    person(input.privateMachineOwnerUserId) ??
    // A worker is its parent's, whatever is stated about it.
    (input.hasParent ? null : person(input.statedUserId))
  )
}

export type SessionLine = Awaited<ReturnType<typeof sessionLine>>

/** Whose the first session of a line is. */
export const ownerOfLine = (line: SessionLine): string | null =>
  line.reduceRight<string | null>(
    (parentOwner, session) => person(ownerOf(session, parentOwner)),
    null
  )

/** A session appeared or got another owner after the rights were asked. */
export class RightsNotAskedError extends Error {}

/**
 * Whether the caller may change a session. Asked before a transaction, because
 * it can reach Core. `confirm` belongs in the transaction: it locks the session
 * and throws `RightsNotAskedError` when the session works for somebody else by
 * then, so that the caller asks again.
 */
export type SessionAnswer = { error: ProjectsError } | SessionGrant
export type SessionGrant = {
  error: null
  confirm: (tx: Prisma.TransactionClient, tenantId: string) => Promise<void>
}

/** The last try of a write: an owner that changed once more answers "busy", and nothing is written. */
export async function lastTry<T>(
  write: () => Promise<T>
): Promise<T | { data: null; error: ProjectsError }> {
  try {
    return await write()
  } catch (error) {
    if (!(error instanceof RightsNotAskedError)) throw error
    return { data: null, error: getError('projects/database-busy') }
  }
}

/** Writes under a parent, and once more when its owner changed meanwhile. */
export async function withParentRights<T>(write: () => Promise<T>) {
  try {
    return await write()
  } catch (error) {
    if (!(error instanceof RightsNotAskedError)) throw error
    return lastTry(write)
  }
}

/** What a check of rights rested on, for the write that follows it. */
export type SessionRights = {
  ownerUserId: string | null
  /** Asks again and keeps the new owner. Answers why the caller may not. */
  askAgain: () => Promise<ProjectsError | null>
}

/** Who asks to change a session. */
export type SessionWriter =
  /** A delegated credential, which its own rules limited before. */
  | { kind: 'worker'; executionId: string }
  | { kind: 'person'; userId: string }
  /** A service key that names no person. */
  | { kind: 'service' }

export type SessionToWrite = {
  id: string
  parentId: string | null
  /** From `ownerOf`; null when nothing records whose it is. */
  ownerUserId: string | null
  /** The person whose private machine it runs on. */
  privateHostUserId: string | null
}

export type WriteAnswer = 'yes' | 'yes-as-admin' | 'no' | 'unknown'

/**
 * Whether a caller may change or end a session, live or ended: its own agent,
 * another session of the same person, the machine that runs it, and an
 * administrator. Two chats of one person share a credential, so the tools keep
 * their own check between those. What costs a read is asked last.
 */
export async function mayWriteSession(
  writer: SessionWriter,
  session: SessionToWrite,
  ask: {
    /** Whether the machine that runs the session makes this call. */
    isHost: () => Promise<boolean>
    /** Null when it cannot be read. */
    isAdmin: (userId: string) => Promise<boolean | null>
  }
): Promise<WriteAnswer> {
  if (writer.kind === 'service') return 'yes'
  if (writer.kind === 'worker')
    return [session.id, session.parentId].includes(writer.executionId)
      ? 'yes'
      : 'no'
  const { userId } = writer
  if (
    session.ownerUserId === null ||
    session.ownerUserId === userId ||
    // Its agent can work under the orchestrator of somebody else.
    session.privateHostUserId === userId ||
    (await ask.isHost())
  )
    return 'yes'
  const admin = await ask.isAdmin(userId)
  if (admin === null) return 'unknown'
  return admin ? 'yes-as-admin' : 'no'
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
