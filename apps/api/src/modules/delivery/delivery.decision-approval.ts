import { getError, type ProjectsError } from '../../http/errors.js'
import { retrieveDecisionApproval } from './delivery.policy-repository.js'

const REVIEW_STATUSES = new Set(['accepted', 'rejected'])

/**
 * Under a `human` decision-approval policy only a person may accept or reject
 * a Decision. A change is agent-authored when an Execution is named, or when
 * the request came from an agent surface (the MCP actor-type or agent-session
 * header, or a delegated credential); see `isAgentCaller`. Only a request with
 * none of these, such as the signed-in web app, counts as a person.
 */
export async function assertDecisionApprovalAllowed(params: {
  projectId: string
  status: string | undefined
  executionId: string | null | undefined
  agentCaller?: boolean
}): Promise<ProjectsError | null> {
  if (!params.executionId && !params.agentCaller) return null
  if (params.status === undefined || !REVIEW_STATUSES.has(params.status))
    return null
  const policy = await retrieveDecisionApproval(params.projectId)
  if (policy !== 'human') return null
  return getError('projects/decision-approval-required', { param: 'status' })
}

/** Request signals that mark an agent caller rather than a person. */
export function isAgentCaller(
  header: (name: string) => string | undefined,
  locals: Record<string, unknown>
): boolean {
  return Boolean(
    locals.projectsDelegation ||
    header('x-876-agent-session') ||
    header('x-issue-actor-type') === 'agent'
  )
}
