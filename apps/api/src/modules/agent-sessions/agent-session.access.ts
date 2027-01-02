import type { Request, RequestHandler, Response } from 'express'
import type { AgentSession } from '@876/projects/contracts'

import {
  getError,
  type ErrorOptions,
  type ProjectsError,
} from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import {
  getActorUserId,
  getSessionPrincipal,
  getSessionUserId,
} from '../../http/session-auth.js'
import { getLogger } from '../../platform/logger.js'
import { isWorkspaceAdmin } from '../../platform/workspace-membership.js'
import { recordDeliveryEvent } from '../delivery/delivery.event-write.js'
import {
  isMachineToken,
  privateMachineOwnerOfToken,
} from '../delivery/delivery.machine-service.js'
import {
  actorFromRequest,
  getAccessibleProjectScope,
  isOrganizationAdminRole,
  isPlainService,
  isProjectsMember,
  projectWriteCheck,
  resolveProjectActor,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import {
  mayWriteSession,
  nameOwners,
  ownerOfLine,
  person,
  RightsNotAskedError,
  type SessionAnswer,
  type PersonProof,
  type SessionLine,
  type SessionRights,
  type SessionWriter,
} from './agent-session.owner.js'
import * as repository from './agent-session.repository.js'
import { mayShowIssue } from './live-record.mapper.js'

const log = getLogger('agent-sessions')

/** The stated person, when they are a member who may use Projects. */
async function statedMember(
  req: Request,
  res: Response,
  organizationId: string
): Promise<string | null> {
  const userId = person(getActorUserId(req, res))
  if (!userId) return null
  try {
    return (await isProjectsMember(organizationId, userId)) ? userId : null
  } catch (error) {
    // Nothing is stored; a later call about the session asks again.
    log.warn(
      { error_name: error instanceof Error ? error.name : typeof error },
      'agent-session-stated-person-unchecked'
    )
    return null
  }
}

/** What this request proves about the person of a session it names. */
export async function personProof(
  req: Request,
  res: Response,
  organizationId: string
): Promise<PersonProof> {
  const token = req.header('x-876-machine-token')?.trim()
  const tenant = token ? await tenants.resolveTenant(organizationId) : null
  return {
    verifiedUserId: getSessionUserId(res),
    privateMachineOwnerUserId: tenant
      ? await privateMachineOwnerOfToken(tenant.id, token!)
      : null,
    statedUserId: await statedMember(req, res, organizationId),
  }
}

const claimedName = (line: SessionLine, userId: string): string | null => {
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
 * service token names, then the one a service key names. An agent that names no
 * person acts for the one its own session works for. It is never the service
 * itself, so without any of these it is a person without a name.
 */
async function writerOf(
  req: Request,
  res: Response,
  tenantId: string | null
): Promise<SessionWriter> {
  const { projectsDelegation: delegation, projectsAuth: auth } = res.locals as {
    projectsDelegation?: { executionId: string }
    projectsAuth?: { userId?: string | null }
  }
  if (delegation) return { kind: 'worker', executionId: delegation.executionId }
  const userId =
    getSessionPrincipal(res)?.userId ??
    person(auth?.userId) ??
    getActorUserId(req, res)
  if (userId) return { kind: 'person', userId }
  const agentSession = req.header('x-876-agent-session')?.trim()
  const membership = req.header('x-actor-membership-id')?.trim()
  if (!membership && !isAgentRequest(req, res)) return { kind: 'service' }
  if (agentSession && !membership && tenantId) {
    const owner = ownerOfLine(
      await repository.sessionLine(tenantId, agentSession)
    )
    if (owner) return { kind: 'person', userId: owner }
  }
  if (!agentSession && !membership) return { kind: 'person', userId: '' }
  const actor = await resolveProjectActor(req, res)
  const named = actor.launcher ?? actor
  return {
    kind: 'person',
    userId: (!named.denied && person(named.attestedUserId)) || '',
  }
}

function isAdmin(res: Response, organizationId: string, userId: string) {
  if (!userId) return Promise.resolve(false)
  const session = getSessionPrincipal(res)
  return session?.userId === userId && session.organizationRole !== undefined
    ? Promise.resolve(isOrganizationAdminRole(session.organizationRole))
    : isWorkspaceAdmin(organizationId, userId)
}

type AskOptions = {
  param?: string
  /** A start or a report from the machine that runs the session. */
  report?: boolean
  /** The Brief a worker under the session gets: its machine may start it again. */
  briefId?: string | undefined
}

/**
 * Whether the machine that runs the session makes the call: it sends its own
 * token. Where a machine starts a worker and reports about it (`report`), its
 * owner counts too, because the launcher there has no token of the machine.
 */
async function isHost(
  req: Request,
  tenantId: string,
  session: SessionLine[number],
  userId: string,
  { report = false, briefId }: AskOptions
): Promise<boolean> {
  const token = req.header('x-876-machine-token')?.trim()
  if (!token && !report) return false
  const bound = session.runtimeBinding?.machine
  const hosts = [
    ...(bound ? [bound] : []),
    ...(await repository.machinesSentTo(tenantId, [session.id])),
    ...(briefId
      ? await repository.machinesOfWorkers(tenantId, session.id, briefId)
      : []),
  ]
  if (report && hosts.some((machine) => machine.ownerUserId === userId))
    return true
  for (const machine of token ? hosts : [])
    if (await isMachineToken(tenantId, machine.id, token!)) return true
  return false
}

type Decision =
  | { error: ProjectsError }
  | {
      error: null
      asAdmin: null | (() => Promise<void>)
      /** Undefined where the answer does not rest on an owner. */
      ownerUserId?: string | null
    }

async function decide(
  req: Request,
  res: Response,
  organizationId: string,
  sessionId: string,
  options: AskOptions
): Promise<Decision> {
  const tenant = await tenants.resolveTenant(organizationId)
  const writer = await writerOf(req, res, tenant?.id ?? null)
  if (writer.kind === 'service') return { error: null, asAdmin: null }
  const fail = (code: Parameters<typeof getError>[0], more?: ErrorOptions) => ({
    error: getError(code, {
      param: options.param ?? 'sessionId',
      ...more,
    }),
  })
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
          ? isHost(req, tenant.id, session, writer.userId, options)
          : Promise.resolve(false),
      isAdmin: (userId) => isAdmin(res, organizationId, userId),
    }
  )
  if (answer === 'yes') return { error: null, asAdmin: null, ownerUserId }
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
    ownerUserId,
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

const ADMIN_CHANGES = Symbol('agent-session-admin-changes')
const SESSION_RIGHTS = Symbol('agent-session-rights')

/**
 * Records what an administrator changed before the answer to it goes out. The
 * newest answer about a session counts, when its rights were asked twice.
 */
function recordBeforeAnswer(
  res: Response,
  sessionId: string,
  record: (() => Promise<void>) | null
) {
  const locals = res.locals as {
    [ADMIN_CHANGES]?: Map<string, () => Promise<void>>
  }
  const known = locals[ADMIN_CHANGES]
  if (!record) return void known?.delete(sessionId)
  if (known) return void known.set(sessionId, record)
  const changes = (locals[ADMIN_CHANGES] = new Map([[sessionId, record]]))
  const answer = res.json.bind(res)
  res.json = (body) => {
    res.json = answer
    if (res.statusCode >= 400) return answer(body)
    void Promise.all([...changes.values()].map((change) => change()))
      .catch((error: unknown) =>
        log.error({ error }, 'agent-session-admin-change-not-recorded')
      )
      .finally(() => answer(body))
    return res
  }
}

/** Asks whether this caller may change a session that the request names. */
export function sessionQuestion(
  req: Request,
  res: Response,
  organizationId: string,
  options: AskOptions = {}
) {
  return async (sessionId: string, param?: string): Promise<SessionAnswer> => {
    const decision = await decide(req, res, organizationId, sessionId, {
      ...options,
      ...(param ? { param } : {}),
    })
    if (decision.error) return { error: decision.error }
    recordBeforeAnswer(res, sessionId, decision.asAdmin)
    const { ownerUserId } = decision
    return {
      error: null,
      confirm: async (tx, tenantId) => {
        if (ownerUserId === undefined) return
        await repository.lockSession(tx, tenantId, sessionId)
        const line = await repository.sessionLine(tenantId, sessionId, tx)
        if (ownerOfLine(line) !== ownerUserId) throw new RightsNotAskedError()
      },
    }
  }
}

/**
 * `sessionQuestion` for a delivery route, which can name a session of any
 * Project: without access to that one the session reads as one that does not
 * exist.
 */
function deliveryQuestion(
  req: Request,
  res: Response,
  organizationId: string,
  missing:
    'projects/execution-parent-not-found' | 'projects/execution-not-found',
  options: AskOptions
) {
  const canWriteProject = projectWriteCheck(req, res, organizationId)
  const ask = sessionQuestion(req, res, organizationId, options)
  return async (sessionId: string): Promise<SessionAnswer> => {
    // The rules of a delegated credential limited its Projects before.
    if (!res.locals.projectsDelegation) {
      const tenant = await tenants.resolveTenant(organizationId)
      const projectId =
        tenant && (await repository.projectOfSession(tenant.id, sessionId))
      if (!projectId || !(await canWriteProject(projectId)))
        return { error: getError(missing) }
    }
    return ask(sessionId)
  }
}

/** Asks about a session that gets a worker. */
export function parentQuestion(
  req: Request,
  res: Response,
  organizationId: string,
  briefId: string | undefined
) {
  return deliveryQuestion(
    req,
    res,
    organizationId,
    'projects/execution-parent-not-found',
    { report: true, briefId }
  )
}

/** Asks about the session that a Brief attempt names as its own. */
export function attemptQuestion(
  req: Request,
  res: Response,
  organizationId: string
) {
  return deliveryQuestion(
    req,
    res,
    organizationId,
    'projects/execution-not-found',
    { report: true }
  )
}

/** What the guard of this request found out about its session. */
export const sessionRights = (res: Response): SessionRights | undefined =>
  (res.locals as { [SESSION_RIGHTS]?: SessionRights })[SESSION_RIGHTS]

/**
 * Lets only those change a session whom `mayWriteSession` allows. It follows
 * the guard of the Project, so that a caller without access is told nothing.
 */
export function requireSessionWriter(
  sessionIdFor: (req: Request) => unknown,
  options: Pick<AskOptions, 'report'> = {}
): RequestHandler {
  return async (req, res, next) => {
    try {
      const named = sessionIdFor(req)
      const sessionId = typeof named === 'string' ? named.trim() : ''
      // Without one the request is invalid, which its own check explains.
      if (!sessionId) return next()
      const rights: SessionRights = { ownerUserId: null, askAgain: ask }
      async function ask() {
        const decision = await decide(
          req,
          res,
          String(req.params.organizationId),
          sessionId,
          options
        )
        if (decision.error) return decision.error
        recordBeforeAnswer(res, sessionId, decision.asAdmin)
        if (decision.ownerUserId !== undefined) {
          rights.ownerUserId = decision.ownerUserId
          ;(res.locals as { [SESSION_RIGHTS]?: SessionRights })[
            SESSION_RIGHTS
          ] = rights
        }
        return null
      }
      const error = await ask()
      if (error) return sendProjectsResult(res, { data: null, error })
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
