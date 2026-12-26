import type { Request, Response } from 'express'
import {
  createWorkHandoffSchema,
  identifyOutsidePullRequestSchema,
  replaceWorkHandoffKeySchema,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import {
  parseRequestInput,
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { resolveRunCreatorUserId } from '../../http/session-auth.js'
import {
  getRequestProjectAccessScope,
  isPlainService,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import {
  handoffParamsSchema,
  listOutsidePullRequestsSchema,
  listWorkHandoffsSchema,
  organizationParamsSchema,
} from './work-handoffs.schemas.js'
import * as outsideService from './work-handoffs.outside-service.js'
import * as service from './work-handoffs.service.js'

const params = { rootParam: 'params' }

export async function create(req: Request, res: Response) {
  const path = parseRequestInput(organizationParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  const body = parseRequestInput(createWorkHandoffSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const { organizationId } = path.data
  return sendProjectsResult(
    res,
    await service.createWorkHandoff(organizationId, body.data, {
      createdByUserId: await resolveRunCreatorUserId(req, res),
      projectWriteError: async (projectId) => {
        const actor = await resolveProjectActor(req, res)
        if (isPlainService(actor))
          return actor.operatorRead ? getError('projects/forbidden') : null
        const access = await resolveProjectScope(
          organizationId,
          projectId,
          actor,
          'write',
          { notFoundCode: 'projects/brief-not-found' }
        )
        return access.error
      },
    }),
    201
  )
}

export async function list(req: Request, res: Response) {
  const path = parseRequestInput(organizationParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = parseRequestInput(listWorkHandoffsSchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const scope = getRequestProjectAccessScope(res)
  return sendProjectsList(
    res,
    await service.listWorkHandoffs(
      path.data.organizationId,
      query.data,
      scope && !scope.unrestricted ? scope.readableIds : undefined
    ),
    req.originalUrl.split('?')[0]!
  )
}

export async function retrieve(req: Request, res: Response) {
  const path = parseRequestInput(handoffParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  return sendProjectsResult(
    res,
    await service.retrieveWorkHandoff(
      path.data.organizationId,
      path.data.handoffId
    )
  )
}

export async function replaceKey(req: Request, res: Response) {
  const path = parseRequestInput(handoffParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  const body = parseRequestInput(replaceWorkHandoffKeySchema, req.body ?? {})
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await service.replaceWorkHandoffKey(
      path.data.organizationId,
      path.data.handoffId,
      body.data
    )
  )
}

export async function revokeKey(req: Request, res: Response) {
  const path = parseRequestInput(handoffParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  return sendProjectsResult(
    res,
    await service.revokeWorkHandoffKey(
      path.data.organizationId,
      path.data.handoffId
    )
  )
}

export async function close(req: Request, res: Response) {
  const path = parseRequestInput(handoffParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  return sendProjectsResult(
    res,
    await service.closeWorkHandoff(
      path.data.organizationId,
      path.data.handoffId
    )
  )
}

/** The projects the caller may read or write; null for every project. */
function projectIds(res: Response, access: 'readableIds' | 'writableIds') {
  const scope = getRequestProjectAccessScope(res)
  return scope && !scope.unrestricted ? scope[access] : null
}

export async function listOutside(req: Request, res: Response) {
  const path = parseRequestInput(organizationParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  const query = parseRequestInput(listOutsidePullRequestsSchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  return sendProjectsList(
    res,
    await outsideService.listOutsidePullRequests(
      path.data.organizationId,
      query.data,
      projectIds(res, 'readableIds')
    ),
    req.originalUrl.split('?')[0]!
  )
}

export async function identifyOutside(req: Request, res: Response) {
  const path = parseRequestInput(organizationParamsSchema, req.params, params)
  if (path.error !== null) return sendProjectsResult(res, path)
  const body = parseRequestInput(identifyOutsidePullRequestSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const actor = await resolveProjectActor(req, res)
  if (isPlainService(actor) && actor.operatorRead)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await outsideService.identifyOutsidePullRequest(
      path.data.organizationId,
      body.data,
      {
        setByUserId: await resolveRunCreatorUserId(req, res),
        readable: projectIds(res, 'readableIds'),
        writable: projectIds(res, 'writableIds'),
      }
    )
  )
}
