import { recordNameAccess } from '../software/project-access.js'
import { z } from 'zod'
import { activityFilterShape } from '../../platform/activity-filter.js'
import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import {
  cloneGoalBodySchema,
  createGoalCustomFieldBodySchema,
  createGoalWithActorBodySchema,
  goalCommentBodySchema,
  goalCommentDeleteQuerySchema,
  goalCommentVisibilityBodySchema,
  goalCommentParamsSchema,
  goalCommentUpdateBodySchema,
  goalDetailParamsSchema,
  goalFieldParamsSchema,
  setGoalCustomFieldsBodySchema,
  updateGoalCustomFieldBodySchema,
  updateGoalWithActorBodySchema,
} from './goal-details.schemas.js'
import * as service from './goal-details.service.js'
import * as workspaceService from './goal-workspace.service.js'
import { organizationParamsSchema } from './work-structure.schemas.js'
import { goalWorkspaceQuerySchema } from './work-structure.schemas.js'

export async function createGoal(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createGoal(
      organizationId,
      createGoalWithActorBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateGoal(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateGoal(
      organizationId,
      id,
      updateGoalWithActorBodySchema.parse(req.body)
    )
  )
}

export async function retrieveSummary(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.goalSummary(organizationId, id)
  )
}

export async function retrieveWorkspace(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  const query = goalWorkspaceQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await workspaceService.retrieve(organizationId, id, {
      limit: query.limit,
      startingAfter: query.starting_after,
    })
  )
}

export async function listComments(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listComments(organizationId, id),
    `/v1/organizations/${organizationId}/goals/${id}/comments`
  )
}

export async function createComment(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createComment(
      organizationId,
      id,
      goalCommentBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateComment(req: Request, res: Response) {
  const { organizationId, id, commentId } = goalCommentParamsSchema.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await service.updateComment(
      organizationId,
      id,
      commentId,
      goalCommentUpdateBodySchema.parse(req.body)
    )
  )
}

export async function removeComment(req: Request, res: Response) {
  const { organizationId, id, commentId } = goalCommentParamsSchema.parse(
    req.params
  )
  const { actorUserId } = goalCommentDeleteQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.deleteComment(organizationId, id, commentId, actorUserId)
  )
}

export async function listEvents(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  const query = z
    .strictObject({
      limit: z.coerce.number().int().min(1).max(100).optional(),
      starting_after: z.string().min(1).optional(),
      ...activityFilterShape,
    })
    .parse(req.query)
  return sendProjectsList(
    res,
    await service.listEvents(
      organizationId,
      id,
      query,
      recordNameAccess(req, res, organizationId)
    ),
    `/v1/organizations/${organizationId}/goals/${id}/events`
  )
}

export async function listCustomFields(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listCustomFields(organizationId),
    `/v1/organizations/${organizationId}/goal-custom-fields`
  )
}

export async function createCustomField(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createCustomField(
      organizationId,
      createGoalCustomFieldBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateCustomField(req: Request, res: Response) {
  const { organizationId, fieldId } = goalFieldParamsSchema.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await service.updateCustomField(
      organizationId,
      fieldId,
      updateGoalCustomFieldBodySchema.parse(req.body)
    )
  )
}

export async function removeCustomField(req: Request, res: Response) {
  const { organizationId, fieldId } = goalFieldParamsSchema.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await service.deleteCustomField(organizationId, fieldId)
  )
}

export async function listCustomFieldValues(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listCustomFieldValues(organizationId, id),
    `/v1/organizations/${organizationId}/goals/${id}/custom-field-values`
  )
}

export async function setCustomFieldValues(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.setCustomFieldValues(
      organizationId,
      id,
      setGoalCustomFieldsBodySchema.parse(req.body)
    ),
    `/v1/organizations/${organizationId}/goals/${id}/custom-field-values`
  )
}

export async function cloneGoal(req: Request, res: Response) {
  const { organizationId, id } = goalDetailParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.cloneGoal(
      organizationId,
      id,
      cloneGoalBodySchema.parse(req.body)
    ),
    201
  )
}

export async function setCommentVisibility(req: Request, res: Response) {
  const { organizationId, id, commentId } = goalCommentParamsSchema.parse(
    req.params
  )
  const { clientVisible } = goalCommentVisibilityBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.setGoalCommentVisibility(
      organizationId,
      id,
      commentId,
      clientVisible
    )
  )
}
