import { getError, type ProjectsError } from '../../http/errors.js'
import { hasAgentCallerSignals } from '../../http/person-attestation.js'
import { retrieveDecisionApproval } from './delivery.policy-repository.js'

const REVIEW_STATUSES = new Set(['accepted', 'rejected'])

type CreatedRecord = { id: string; createdAt: bigint }

/** The part of an id that orders by creation time. */
export function idTime(id: string): string {
  return id.slice(id.indexOf('_') + 1)
}

/** Ids order by creation time, which tells apart two records of one second. */
export function addedAfter(
  decision: CreatedRecord,
  approval: CreatedRecord
): boolean {
  return (
    decision.createdAt > approval.createdAt ||
    (decision.createdAt === approval.createdAt &&
      idTime(decision.id) > idTime(approval.id))
  )
}

/**
 * Acceptance and supersession require a verified person. Rejection follows
 * the project's decision-approval policy. A caller is non-human when an Execution is named, when the
 * request came from an agent surface (the MCP actor-type or agent-session
 * header, or a delegated credential; see `isAgentCaller`), or when performed
 * by an automated system actor (`systemActor`, such as plan reconcile), or when
 * the request carries no server-verified person (`verifiedPersonId: null` or missing, a
 * service credential or an `x-actor-user-id` header alone). Only a request with
 * none of these, such as the signed-in web app, counts as a person.
 */
export async function assertDecisionApprovalAllowed(params: {
  projectId: string | null
  status: string | undefined
  executionId: string | null | undefined
  agentCaller?: boolean
  systemActor?: boolean
  /**
   * The server-verified person (`getSessionUserId`), passed explicitly by every
   * caller. `null` means no verified person: a service credential without a
   * session is not a person, so the absence of agent signals proves nothing.
   * Fails closed: anything but a non-empty id (including a missing value at
   * run time) counts as "not a person".
   */
  verifiedPersonId: string | null
}): Promise<ProjectsError | null> {
  const unverified =
    typeof params.verifiedPersonId !== 'string' || !params.verifiedPersonId
  if (
    !params.executionId &&
    !params.agentCaller &&
    !params.systemActor &&
    !unverified
  )
    return null
  if (params.status === 'accepted' || params.status === 'superseded')
    return getError('projects/decision-approval-required', { param: 'status' })
  if (!params.projectId || params.status === undefined || !REVIEW_STATUSES.has(params.status))
    return null
  const policy = await retrieveDecisionApproval(params.projectId)
  if (policy !== 'human') return null
  return getError('projects/decision-approval-required', { param: 'status' })
}

/** Who is calling a Decision service: the verified person, or null. */
export type DecisionCaller = {
  agentCaller?: boolean
  actorUserId?: string | null
  verifiedPersonId: string | null
  systemActor?: boolean
}

/** Default for in-process callers that carry no request: not a person. */
export const NOT_A_PERSON: DecisionCaller = { verifiedPersonId: null }

/** Request signals that mark an agent caller rather than a person. */
export function isAgentCaller(
  header: (name: string) => string | undefined,
  locals: Record<string, unknown>
): boolean {
  return hasAgentCallerSignals(header, locals)
}
