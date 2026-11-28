import type { Request, Response } from 'express'
import { z } from 'zod'

import { sendProjectsResult } from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { actorFromRequest } from '../software/knowledge.actor.js'
import type { ProjectActor } from './project-activity.js'
import { addProjectDependencySchema } from './project-dependencies.schemas.js'
import * as service from './project-dependencies.service.js'
import { projectParamsSchema } from './projects.schemas.js'

function actorOf(req: Request, res: Response): ProjectActor {
  const userId = getSessionUserId(res)
  if (userId) return { type: 'user', id: userId }
  const type = req.header('x-issue-actor-type')
  if (type === 'agent' || type === 'system')
    return { type, id: req.header('x-issue-actor-id')?.trim() || null }
  return { type: 'system', id: null }
}

const dependencyParamSchema = projectParamsSchema.extend({
  dependencyId: z.string().trim().min(1),
})

export async function listDependencies(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const result = await service.listDependencies(
    params.organizationId,
    params.projectId,
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function addDependency(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = addProjectDependencySchema.parse(req.body)
  const result = await service.addDependency(
    params.organizationId,
    params.projectId,
    body,
    actorOf(req, res),
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function removeDependency(req: Request, res: Response) {
  const params = dependencyParamSchema.parse(req.params)
  const result = await service.removeDependency(
    params.organizationId,
    params.projectId,
    params.dependencyId,
    actorOf(req, res),
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result)
}
