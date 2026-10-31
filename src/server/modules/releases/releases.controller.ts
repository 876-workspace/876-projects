import type { Request, Response } from 'express'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import type { ProjectActor } from '../projects/project-activity.js'
import {
  createReleaseBodySchema,
  listReleasesQuerySchema,
  projectReleasesParamsSchema,
  releaseIdParamsSchema,
  updateReleaseBodySchema,
} from './releases.schemas.js'
import * as service from './releases.service.js'

function actorOf(req: Request, res: Response): ProjectActor {
  const userId = getSessionUserId(res)
  if (userId) return { type: 'user', id: userId }
  const type = req.header('x-issue-actor-type')
  if (type === 'agent' || type === 'system')
    return { type, id: req.header('x-issue-actor-id')?.trim() || null }
  return { type: 'system', id: null }
}

export async function list(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const query = listReleasesQuerySchema.parse(req.query)
  const result = await service.list(params.organizationId, params.projectId, query)
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsList(
    res,
    {
      data: {
        items: result.data.items,
        hasMore: result.data.hasMore,
        totalCount: result.data.totalCount,
      },
      error: null,
    },
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/releases`
  )
}

export async function create(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = createReleaseBodySchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.create(
    params.organizationId,
    params.projectId,
    body,
    actor
  )
  return sendProjectsResult(res, result, 201)
}

export async function retrieve(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const result = await service.retrieve(
    params.organizationId,
    params.projectId,
    params.releaseId
  )
  return sendProjectsResult(res, result)
}

export async function update(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const body = updateReleaseBodySchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.update(
    params.organizationId,
    params.projectId,
    params.releaseId,
    body,
    actor
  )
  return sendProjectsResult(res, result)
}

export async function remove(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const actor = actorOf(req, res)
  const result = await service.remove(
    params.organizationId,
    params.projectId,
    params.releaseId,
    actor
  )
  if (result.error) return sendProjectsError(res, result.error.code)
  return res.status(204).end()
}

export async function page(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const result = await service.getReleasePage(
    params.organizationId,
    params.projectId,
    params.releaseId
  )
  return sendProjectsResult(res, result)
}
