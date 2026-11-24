import type { Request, Response } from 'express'
import {
  behaviourCategorySchema,
  behaviourChangeInputSchema,
  behaviourChangePatchSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

import { sendProjectsResult } from '../../http/result.js'
import { actorFromRequest } from '../software/knowledge.actor.js'
import * as service from './behaviour.service.js'

const project = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})
const withId = project.extend({ id: z.string().trim().min(1) })
const query = z.strictObject({
  entity: z.string().trim().min(1).optional(),
  category: behaviourCategorySchema.optional(),
  needs_review: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  starting_after: z.string().trim().min(1).optional(),
})

export async function list(req: Request, res: Response) {
  const params = project.parse(req.params)
  const filters = query.parse(req.query)
  return sendProjectsResult(
    res,
    await service.listBehaviourChanges(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      {
        entity: filters.entity,
        category: filters.category,
        needsReview: filters.needs_review,
        limit: filters.limit,
        after: filters.starting_after,
      }
    )
  )
}

export async function create(req: Request, res: Response) {
  const params = project.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createBehaviourChange(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      behaviourChangeInputSchema.parse(req.body)
    ),
    201
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getBehaviourChange(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id
    )
  )
}

export async function update(req: Request, res: Response) {
  const params = withId.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateBehaviourChange(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.id,
      behaviourChangePatchSchema.parse(req.body)
    )
  )
}
