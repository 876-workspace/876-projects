import type { Request, Response } from 'express'
import { z } from 'zod'
import { getError } from '../../http/errors.js'
import { parseRequestInput, sendProjectsResult } from '../../http/result.js'
import {
  getActorUserId,
  resolveRunCreatorUserId,
} from '../../http/session-auth.js'
import {
  getRequestProjectAccessScope,
  isEffectiveAdmin,
  isPlainService,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import { listClaims } from '../issue-claims/issue-claim.list.js'
import {
  claimOrCreate,
  claimOrCreateSchema,
  pathCheck,
  pathCheckSchema,
  pathIndex,
} from '../issue-claims/issue-claim.api.js'
import * as service from './agent-session.service.js'
import { live as liveView } from './agent-session.live.js'
import {
  startSchema,
  updateSchema,
  endSchema,
  listSchema,
  liveSchema,
  paramsSchema,
  retrieveSchema,
} from './agent-session.schemas.js'

const organizationSchema = z.object({ organizationId: z.string().min(1) })

export async function start(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(startSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await service.start(
      params.data.organizationId,
      body.data,
      getActorUserId(req, res),
      async (projectId) => {
        const actor = await resolveProjectActor(req, res)
        if (isPlainService(actor)) return !actor.operatorRead
        const access = await resolveProjectScope(
          params.data.organizationId,
          projectId,
          actor,
          'write'
        )
        return access.error === null
      },
      await resolveRunCreatorUserId(req, res)
    ),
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
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsResult(
    res,
    await service.list(
      params.data.organizationId,
      query.data,
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
}
export async function live(req: Request, res: Response) {
  const params = parseRequestInput(organizationSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(liveSchema, req.query, { rootParam: 'query' })
  if (query.error !== null) return sendProjectsResult(res, query)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsResult(
    res,
    await liveView(
      params.data.organizationId,
      {
        userId: getActorUserId(req, res),
        admin: isEffectiveAdmin(await resolveProjectActor(req, res)),
      },
      { scope: query.data.scope, machineId: query.data.machine },
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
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
  const found = await service.retrieve(
    organizationId,
    sessionId,
    known.size > 0 ? isKnown : undefined
  )
  if (found.error !== null) return sendProjectsResult(res, found)
  return sendRevised(res, found.data.revision, found.data.session, isKnown)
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
    return sendProjectsResult(
      res,
      await service.update(
        params.data.organizationId,
        params.data.sessionId,
        body.data
      )
    )

  const createdByUserId = await resolveRunCreatorUserId(req, res)
  return sendProjectsResult(
    res,
    await service.update(
      params.data.organizationId,
      params.data.sessionId,
      body.data,
      isDelegated
        ? { createdByUserId }
        : {
            actorUserId: getActorUserId(req, res),
            createdByUserId,
            canWriteProject: async (projectId) => {
              const actor = await resolveProjectActor(req, res)
              if (isPlainService(actor)) return !actor.operatorRead
              const access = await resolveProjectScope(
                params.data.organizationId,
                projectId,
                actor,
                'write'
              )
              return access.error === null
            },
          }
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
  return sendProjectsResult(
    res,
    await service.end(
      params.data.organizationId,
      params.data.sessionId,
      body.data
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
