import type { Request, RequestHandler, Response } from 'express'
import type { AgentSession } from '@876/projects/contracts'

import {
  getError,
  type ErrorOptions,
  type ProjectsError,
} from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import { getActorUserId, getSessionPrincipal } from '../../http/session-auth.js'
import { getLogger } from '../../platform/logger.js'
import { isWorkspaceAdmin } from '../../platform/workspace-membership.js'
import { LOCAL_OPERATOR_USER_ID } from '../../providers/identity/local-service.js'
import { recordDeliveryEvent } from '../delivery/delivery.event-write.js'
import { isMachineToken } from '../delivery/delivery.machine-service.js'
import {
  actorFromRequest,
  getAccessibleProjectScope,
  isOrganizationAdminRole,
  isPlainService,
  resolveProjectActor,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import {
  mayWriteSession,
  nameOwners,
  ownerOf,
  type SessionWriter,
} from './agent-session.owner.js'
import * as repository from './agent-session.repository.js'
import { mayShowIssue } from './live-record.mapper.js'

const log = getLogger('agent-sessions')

type Line = Awaited<ReturnType<typeof repository.sessionLine>>

/** The installation's own key owns what it enrolled for everybody. */
const person = (userId: string | null | undefined): string | null =>
  userId && userId !== LOCAL_OPERATOR_USER_ID ? userId : null

/** Whose the first session of a line is. */
const ownerOfLine = (line: Line): string | null =>
  line.reduceRight<string | null>(
    (parentOwner, session) => person(ownerOf(session, parentOwner)),
    null
  )

const claimedName = (line: Line, userId: string): string | null => {
  for (const session of line)
    for (const claim of session.issueClaims)
      if (claim.ownerUserId === userId && claim.ownerName)
        return claim.ownerName
  return null
}

/** The person a session works for; null when nothing records one. */
export async function sessionOwner(
  organizationId: string,
  sessionId: string
): Promise<{ userId: string; userName: string | null } | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const line = await repository.sessionLine(tenant.id, sessionId)
  const userId = ownerOfLine(line)
  return userId ? { userId, userName: claimedName(line, userId) } : null
}

/**
 * Who calls, from the strongest proof: a person's session, the person a signed
 * service token names, then the one a service key names. The
 * `x-876-agent-session` header names the session to credit, not the caller.
 */
async function writerOf(req: Request, res: Response): Promise<SessionWriter> {
  const { projectsDelegation: delegation, projectsAuth: auth } = res.locals as {
    projectsDelegation?: { executionId: string }
    projectsAuth?: { userId?: string | null }
  }
  if (delegation) return { kind: 'worker', executionId: delegation.executionId }
  let userId =
    getSessionPrincipal(res)?.userId ??
    person(auth?.userId) ??
    getActorUserId(req, res)
  if (!userId && req.header('x-actor-membership-id')?.trim()) {
    const actor = await resolveProjectActor(req, res)
    userId = (actor.launcher ?? actor).attestedUserId ?? null
    // A membership that names nobody is not the service itself.
    if (!userId) return { kind: 'person', userId: '' }
  }
  return userId ? { kind: 'person', userId } : { kind: 'service' }
}

function isAdmin(res: Response, organizationId: string, userId: string) {
  const session = getSessionPrincipal(res)
  return session?.userId === userId && session.organizationRole !== undefined
    ? Promise.resolve(isOrganizationAdminRole(session.organizationRole))
    : isWorkspaceAdmin(organizationId, userId)
}

/**
 * Whether the machine that runs the session makes the call: it sends its own
 * token. Where a machine starts a worker and reports about it (`report`), its
 * owner counts too, because the launcher there has no token of the machine.
 */
async function isHost(
  req: Request,
  tenantId: string,
  session: Line[number],
  userId: string,
  report: boolean
): Promise<boolean> {
  const token = req.header('x-876-machine-token')?.trim()
  if (!token && !report) return false
  const bound = session.runtimeBinding?.machine
  const hosts = [
    ...(bound ? [bound] : []),
    ...(await repository.machinesSentTo(tenantId, session.id)),
  ]
  if (report && hosts.some((machine) => machine.ownerUserId === userId))
    return true
  for (const machine of token ? hosts : [])
    if (await isMachineToken(tenantId, machine.id, token!)) return true
  return false
}

type Decision =
  | { error: ProjectsError }
  | { error: null; asAdmin: null | (() => Promise<void>) }

async function decide(
  req: Request,
  res: Response,
  organizationId: string,
  sessionId: string,
  options: { report?: boolean; param?: string }
): Promise<Decision> {
  const writer = await writerOf(req, res)
  if (writer.kind === 'service') return { error: null, asAdmin: null }
  const fail = (code: Parameters<typeof getError>[0], more?: ErrorOptions) => ({
    error: getError(code, {
      param: options.param ?? 'sessionId',
      ...more,
    }),
  })
  const tenant = await tenants.resolveTenant(organizationId)
  const line = tenant ? await repository.sessionLine(tenant.id, sessionId) : []
  const session = line[0]
  if (!tenant || !session) return fail('agent-sessions/not-found')
  const ownerUserId = ownerOfLine(line)
  const machine = session.runtimeBinding?.machine
  const answer = await mayWriteSession(
    writer,
    {
      id: session.id,
      parentId: session.parentExecutionId,
      ownerUserId,
      privateHostUserId:
        machine?.visibility === 'private' ? person(machine.ownerUserId) : null,
    },
    {
      isHost: () =>
        writer.kind === 'person'
          ? isHost(
              req,
              tenant.id,
              session,
              writer.userId,
              options.report ?? false
            )
          : Promise.resolve(false),
      isAdmin: (userId) => isAdmin(res, organizationId, userId),
    }
  )
  if (answer === 'yes') return { error: null, asAdmin: null }
  if (answer === 'unknown') return fail('projects/identity-unavailable')
  if (answer === 'no') {
    const owner = ownerUserId
      ? { userId: ownerUserId, userName: claimedName(line, ownerUserId) }
      : null
    if (owner) await nameOwners(organizationId, [owner])
    return fail('agent-sessions/not-yours', {
      params: { owner: owner?.userName ?? 'another person' },
      details: { sessionId, owner },
    })
  }
  const userId = (writer as { userId: string }).userId
  return {
    error: null,
    asAdmin: async () => {
      const admin = { userId, userName: null as string | null }
      await nameOwners(organizationId, [admin])
      await recordDeliveryEvent(tenant.id, {
        projectId: session.run.projectId,
        issueId: session.assignedIssueId ?? session.run.issueId,
        runId: session.runId,
        subjectType: 'execution',
        subjectId: session.id,
        executionId: session.id,
        eventType: 'execution.changed-by-admin',
        actorType: 'user',
        actorUserId: userId,
        metadata: {
          adminName: admin.userName,
          ownerUserId,
          operation: `${req.method} ${String(req.route?.path ?? req.path)}`,
        },
      })
    },
  }
}

/** Records what an administrator changed before the answer to it goes out. */
function recordBeforeAnswer(res: Response, record: () => Promise<void>) {
  const answer = res.json.bind(res)
  res.json = (body) => {
    res.json = answer
    if (res.statusCode >= 400) return answer(body)
    void record()
      .catch((error: unknown) =>
        log.error({ error }, 'agent-session-admin-change-not-recorded')
      )
      .finally(() => answer(body))
    return res
  }
}

/** Why this caller may not change a session, or null when they may. */
export function sessionWriteRefusal(
  req: Request,
  res: Response,
  organizationId: string
) {
  return async (
    sessionId: string,
    param?: string
  ): Promise<ProjectsError | null> => {
    const decision = await decide(req, res, organizationId, sessionId, {
      ...(param ? { param } : {}),
    })
    if (decision.error) return decision.error
    if (decision.asAdmin) recordBeforeAnswer(res, decision.asAdmin)
    return null
  }
}

/**
 * Lets only those change a session whom `mayWriteSession` allows. It follows
 * the guard of the Project, so that a caller without access is told nothing.
 */
export function requireSessionWriter(
  sessionIdFor: (req: Request) => unknown,
  options: {
    /** A start or a report from the machine that runs the session. */
    report?: boolean
  } = {}
): RequestHandler {
  return async (req, res, next) => {
    try {
      const sessionId = sessionIdFor(req)
      // Without one the request is invalid, which its own check explains.
      if (typeof sessionId !== 'string' || !sessionId.trim()) return next()
      const decision = await decide(
        req,
        res,
        String(req.params.organizationId),
        sessionId.trim(),
        options
      )
      if (decision.error)
        return sendProjectsResult(res, { data: null, error: decision.error })
      if (decision.asAdmin) recordBeforeAnswer(res, decision.asAdmin)
      next()
    } catch (error) {
      if (!sendAccessFailure(res, error)) next(error)
    }
  }
}

/**
 * The sessions of an answer without the assigned Issues of Projects that the
 * caller may not open. A session stays readable through the Project of its Run.
 */
export async function withoutHiddenIssues(
  req: Request,
  res: Response,
  organizationId: string,
  sessions: readonly AgentSession[]
): Promise<AgentSession[]> {
  const all = (of: readonly AgentSession[]): AgentSession[] =>
    of.flatMap((session) => [session, ...all(session.children ?? [])])
  const tenant = isPlainService(actorFromRequest(req, res))
    ? null
    : await tenants.resolveTenant(organizationId)
  if (!tenant) return [...sessions]
  const elsewhere = await repository.assignedIssuesElsewhere(
    tenant.id,
    all(sessions).map((session) => session.id)
  )
  if (!elsewhere.length) return [...sessions]
  const scope = await getAccessibleProjectScope(
    tenant.id,
    await resolveProjectActor(req, res)
  )
  if (scope.unrestricted) return [...sessions]
  const hidden = new Map(
    elsewhere
      .filter(({ issue }) => !mayShowIssue(issue, scope.readableIds))
      .map(({ sessionId, issue }) => [sessionId, issue.title])
  )
  const shown = (session: AgentSession): AgentSession => {
    const children = session.children && session.children.map(shown)
    const title = hidden.get(session.id)
    if (title === undefined)
      return children ? { ...session, children } : session
    const { issueDone: _done, goalName: _goal, ...rest } = session
    return {
      ...rest,
      issueId: '',
      issueKey: null,
      goalId: null,
      title: session.title === title ? 'Agent session' : session.title,
      ...(children ? { children } : {}),
    }
  }
  return hidden.size ? sessions.map(shown) : [...sessions]
}
