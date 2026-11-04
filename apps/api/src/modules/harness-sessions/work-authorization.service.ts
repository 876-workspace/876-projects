import {
  deriveCurrentPermission,
  sessionAuthorizationSchema,
  type AuthorizationRecord,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { retrieveSession } from './harness-session.service.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import * as repository from './work-authorization.repository.js'

async function resolveContext(
  organizationId: string,
  sessionId: string,
  issueRef: string,
  requireActive = false
) {
  const session = await retrieveSession(organizationId, sessionId)
  if (session.error) return session
  const issue = await retrieveIssue(organizationId, issueRef)
  if (issue.error) return issue
  if (
    (requireActive && session.data.status !== 'active') ||
    session.data.projectId !== issue.data.projectId
  )
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable'),
    }
  return { data: { session: session.data, issue: issue.data }, error: null }
}

export async function currentAuthorization(
  organizationId: string,
  sessionId: string,
  issueRef: string
) {
  const context = await resolveContext(organizationId, sessionId, issueRef)
  if (context.error) return context
  const { session, issue } = context.data
  const events = await repository.listAuthorization(
    session.tenantId,
    session.externalSessionId ?? session.id,
    issue.id
  )
  return {
    data: sessionAuthorizationSchema.parse({
      object: 'session-authorization',
      sessionId,
      issueId: issue.id,
      events,
      permission: deriveCurrentPermission(events),
    }),
    error: null,
  }
}

export async function recordAuthorization(
  organizationId: string,
  sessionId: string,
  input: AuthorizationRecord
) {
  const context = await resolveContext(
    organizationId,
    sessionId,
    input.issueId,
    true
  )
  if (context.error) return context
  const { session, issue } = context.data
  await repository.recordAuthorization(
    session.tenantId,
    session.externalSessionId ?? session.id,
    { ...input, issueId: issue.id },
    session.id
  )
  return currentAuthorization(organizationId, sessionId, issue.id)
}
