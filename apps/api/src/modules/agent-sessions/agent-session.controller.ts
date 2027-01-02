import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'
import type { AgentSession } from '@876/projects/contracts'
import { z } from 'zod'
import { getError } from '../../http/errors.js'
import {
  parseRequestInput,
  sendProjectsResult,
  type ServiceResult,
} from '../../http/result.js'
import {
  getActorUserId,
  resolveRunCreatorUserId,
} from '../../http/session-auth.js'
import {
  getRequestProjectAccessScope,
  projectWriteCheck,
} from '../software/project-access.js'
import { listClaims } from '../issue-claims/issue-claim.list.js'
import {
  claimLocation,
  claimLocationSchema,
  claimOrCreate,
  claimOrCreateSchema,
  pathCheck,
  pathCheckSchema,
  pathIndex,
} from '../issue-claims/issue-claim.api.js'
import {
  personProof,
  sessionOwner,
  sessionRights,
  sessionQuestion,
  withoutHiddenIssues,
} from './agent-session.access.js'
import * as service from './agent-session.service.js'
import {
  startSchema,
  updateSchema,
  endSchema,
  listSchema,
  paramsSchema,
  retrieveSchema,
} from './agent-session.schemas.js'

/** Sends a session without the Issues that its reader may not open. */
async function sendSession(
  req: Request,
  res: Response,
  organizationId: string,
  result: ServiceResult<AgentSession>
) {
  if (result.error !== null) return sendProjectsResult(res, result)
  const [session] = await withoutHiddenIssues(req, res, organizationId, [
    result.data,
  ])
  return sendProjectsResult(res, { data: session, error: null })
}

const organizationSchema = z.object({ organizationId: z.string().min(1) })

export async function start(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(startSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const { organizationId } = params.data
  const proof = await personProof(req, res, organizationId)
  const started = await service.start(
    organizationId,
    body.data,
    getActorUserId(req, res),
    projectWriteCheck(req, res, organizationId),
    await resolveRunCreatorUserId(req, res),
    sessionQuestion(req, res, organizationId),
    proof
  )
  if (started.error !== null) return sendProjectsResult(res, started)
  // A start can return a session that was there and has no person yet.
  await service.keepPerson(
    organizationId,
    started.data.session.id,
    async () => proof
  )
  const [session] = await withoutHiddenIssues(req, res, organizationId, [
    started.data.session,
  ])
  return sendProjectsResult(
    res,
    { data: { ...started.data, session: session! }, error: null },
    201
  )
}
export async function list(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(listSchema, req.query, { rootParam: 'query' })
  if (query.error !== null) return sendProjectsResult(res, query)
  const { organizationId } = params.data
  const scope = getRequestProjectAccessScope(res)
  const listed = await service.list(
    organizationId,
    query.data,
    scope && !scope.unrestricted ? scope.readableIds : undefined
  )
  if (listed.error !== null) return sendProjectsResult(res, listed)
  return sendProjectsResult(res, {
    data: {
      ...listed.data,
      sessions: await withoutHiddenIssues(
        req,
        res,
        organizationId,
        listed.data.sessions
      ),
    },
    error: null,
  })
}
export async function retrieve(req: Request, res: Response) {
  const params = parseRequestInput(paramsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(retrieveSchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const { organizationId, sessionId } = params.data
  const known = knownRevisions(req)
  const isKnown = (revision: string) => known.has(revision)
  if (query.data.view === 'status') {
    const status = await service.status(organizationId, sessionId)
    if (status.error !== null) return sendProjectsResult(res, status)
    return sendRevised(res, status.data.revision, status.data, isKnown)
  }
  const owner = await sessionOwner(organizationId, sessionId)
  // The owner is not among the rows that the revision covers.
  const revised = (revision: string) =>
    owner
      ? createHash('sha256')
          .update(`${revision} ${owner.userId} ${owner.userName ?? ''}`)
          .digest('base64url')
      : revision
  const found = await service.retrieve(
    organizationId,
    sessionId,
    known.size > 0 ? (revision) => isKnown(revised(revision)) : undefined
  )
  if (found.error !== null) return sendProjectsResult(res, found)
  const { session, revision } = found.data
  const [shown] = session
    ? await withoutHiddenIssues(req, res, organizationId, [session])
    : []
  return sendRevised(
    res,
    revised(revision),
    shown && {
      ...shown,
      userId: owner?.userId ?? null,
      userName: owner?.userName ?? null,
    },
    isKnown
  )
}

/**
 * The revisions a caller holds, from `If-None-Match`. A proxy that compresses
 * an answer marks its tag as weak, which changes nothing here.
 */
function knownRevisions(req: Request): ReadonlySet<string> {
  return new Set(
    [...(req.get('if-none-match') ?? '').matchAll(/(?:W\/)?"([^"]*)"/g)].map(
      (match) => match[1]!
    )
  )
}

/** Answers with the revision as the tag, and without a body when it is known. */
function sendRevised(
  res: Response,
  revision: string,
  data: unknown,
  isKnown: (revision: string) => boolean
) {
  res.setHeader('ETag', `"${revision}"`)
  return isKnown(revision)
    ? res.status(304).end()
    : sendProjectsResult(res, { data, error: null })
}

/** Answers an update, after an accepted one named the session's person. */
async function sendUpdated(
  req: Request,
  res: Response,
  organizationId: string,
  sessionId: string,
  result: ServiceResult<AgentSession>
) {
  if (result.error === null)
    await service.keepPerson(organizationId, sessionId, () =>
      personProof(req, res, organizationId)
    )
  return sendSession(req, res, organizationId, result)
}

export async function update(req: Request, res: Response) {
  const params = parseRequestInput(paramsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(updateSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  // Owner check: only the person's own credentials move a session between
  // parents; a delegated worker token can never re-parent itself or others.
  if (
    body.data.parentId !== undefined &&
    (res.locals as { projectsDelegation?: unknown }).projectsDelegation
  )
    return sendProjectsResult(res, {
      data: null,
      error: getError('agent-sessions/reparent-forbidden', {
        param: 'parentId',
      }),
    })
  const hasPlacement =
    body.data.issueKey !== undefined ||
    body.data.projectId !== undefined ||
    body.data.projectKey !== undefined ||
    body.data.goalId !== undefined
  const isDelegated = Boolean(
    (res.locals as { projectsDelegation?: unknown }).projectsDelegation
  )
  if (hasPlacement && isDelegated)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/forbidden', {
        param:
          body.data.issueKey !== undefined
            ? 'issueKey'
            : body.data.projectId !== undefined
              ? 'projectId'
              : body.data.projectKey !== undefined
                ? 'projectKey'
                : 'goalId',
      }),
    })
  const hasTaskIssue = Boolean(body.data.tasks?.some((task) => task.issueId))
  // A new parent may be on another project, whose write access is checked too.
  if (!hasPlacement && !hasTaskIssue && !body.data.parentId)
    return sendUpdated(
      req,
      res,
      params.data.organizationId,
      params.data.sessionId,
      await service.update(
        params.data.organizationId,
        params.data.sessionId,
        body.data,
        undefined,
        sessionRights(res)
      )
    )

  const createdByUserId = await resolveRunCreatorUserId(req, res)
  return sendUpdated(
    req,
    res,
    params.data.organizationId,
    params.data.sessionId,
    await service.update(
      params.data.organizationId,
      params.data.sessionId,
      body.data,
      isDelegated
        ? { createdByUserId }
        : {
            actorUserId: getActorUserId(req, res),
            createdByUserId,
            canWriteProject: projectWriteCheck(
              req,
              res,
              params.data.organizationId
            ),
            askSession: sessionQuestion(req, res, params.data.organizationId),
          },
      sessionRights(res)
    )
  )
}
export async function end(req: Request, res: Response) {
  const params = parseRequestInput(paramsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(endSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendSession(
    req,
    res,
    params.data.organizationId,
    await service.end(
      params.data.organizationId,
      params.data.sessionId,
      body.data,
      sessionRights(res)
    )
  )
}

const claimsQuerySchema = z.object({
  projectId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})
export async function listIssueClaims(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(claimsQuerySchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsResult(
    res,
    await listClaims(
      params.data.organizationId,
      query.data,
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
}

export async function claimOrCreateIssue(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(claimOrCreateSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const actorUserId = getActorUserId(req, res)
  const result = await claimOrCreate(
    params.data.organizationId,
    body.data,
    actorUserId
  )
  // The first Issue a bucket session claims or creates becomes its Issue.
  if (result.error === null && result.data.issue !== null)
    await service.moveBucketSessionToIssue(
      params.data.organizationId,
      body.data.sessionId,
      result.data.issue.identifier,
      actorUserId,
      await resolveRunCreatorUserId(req, res)
    )
  return sendProjectsResult(res, result)
}

export async function locateClaim(req: Request, res: Response) {
  const params = parseRequestInput(paramsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(claimLocationSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await claimLocation(
      params.data.organizationId,
      params.data.sessionId,
      body.data
    )
  )
}

export async function checkPath(req: Request, res: Response) {
  const params = parseRequestInput(paramsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(pathCheckSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsResult(
    res,
    await pathCheck(
      params.data.organizationId,
      params.data.sessionId,
      body.data,
      getActorUserId(req, res),
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
}

export async function listPathIndex(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsResult(
    res,
    await pathIndex(
      params.data.organizationId,
      getActorUserId(req, res),
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
}
