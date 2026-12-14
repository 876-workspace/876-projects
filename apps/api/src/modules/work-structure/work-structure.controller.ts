import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import {
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import {
  applyPresetBodySchema,
  createCustomFieldBodySchema,
  createGoalBodySchema,
  createWorkItemTypeBodySchema,
  createWorkflowStateBodySchema,
  customFieldValueParamsSchema,
  deleteGoalQuerySchema,
  issueParamsSchema,
  goalListQuerySchema,
  goalVisibilityBodySchema,
  organizationParamsSchema,
  resourceParamsSchema,
  setCustomFieldValueBodySchema,
  updateCustomFieldBodySchema,
  updateGoalBodySchema,
  updateWorkItemTypeBodySchema,
  updateWorkflowStateBodySchema,
  reorderWorkflowStatesBodySchema,
  workflowStateListQuerySchema,
} from './work-structure.schemas.js'
import * as service from './work-structure.service.js'

export async function listWorkItemTypes(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listWorkItemTypes(organizationId),
    `/v1/organizations/${organizationId}/work-item-types`
  )
}
export async function createWorkItemType(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createWorkItemType(
      organizationId,
      createWorkItemTypeBodySchema.parse(req.body)
    ),
    201
  )
}
export async function retrieveWorkItemType(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveWorkItemType(organizationId, id)
  )
}
export async function updateWorkItemType(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateWorkItemType(
      organizationId,
      id,
      updateWorkItemTypeBodySchema.parse(req.body)
    )
  )
}
export async function removeWorkItemType(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeWorkItemType(organizationId, id)
  )
}

export async function listWorkflowStates(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { teamId, scope } = workflowStateListQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    scope === 'visible'
      ? await service.listVisibleWorkflowStates(organizationId)
      : await service.listWorkflowStates(organizationId, teamId),
    `/v1/organizations/${organizationId}/workflow-states`
  )
}
export async function createWorkflowState(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createWorkflowState(
      organizationId,
      createWorkflowStateBodySchema.parse(req.body)
    ),
    201
  )
}
export async function reorderWorkflowStates(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { stateIds } = reorderWorkflowStatesBodySchema.parse(req.body)
  return sendProjectsList(
    res,
    await service.reorderWorkflowStates(organizationId, stateIds),
    `/v1/organizations/${organizationId}/workflow-states`
  )
}

export async function retrieveWorkflowState(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveWorkflowState(organizationId, id)
  )
}
export async function updateWorkflowState(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateWorkflowState(
      organizationId,
      id,
      updateWorkflowStateBodySchema.parse(req.body)
    )
  )
}
export async function removeWorkflowState(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeWorkflowState(organizationId, id)
  )
}

export async function listGoals(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const query = goalListQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.projectId) {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      organizationId,
      query.projectId,
      actor,
      'read'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  }
  const result = await service.listGoals(
    organizationId,
    query.projectId,
    query.status,
    query.q,
    { teamId: query.teamId, ownerUserId: query.ownerUserId }
  )
  if (result.error === null && scope && !scope.unrestricted) {
    result.data = result.data.filter((goal) =>
      scope.readableIds.has(goal.projectId)
    )
  }
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${organizationId}/goals`
  )
}
export async function createGoal(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createGoal(
      organizationId,
      createGoalBodySchema.parse(req.body)
    ),
    201
  )
}
export async function retrieveGoal(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveGoal(organizationId, id)
  )
}
export async function updateGoal(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateGoal(
      organizationId,
      id,
      updateGoalBodySchema.parse(req.body)
    )
  )
}
export async function removeGoal(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  const options = deleteGoalQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.removeGoal(organizationId, id, options)
  )
}

export async function listCustomFields(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listCustomFields(organizationId),
    `/v1/organizations/${organizationId}/custom-fields`
  )
}
export async function createCustomField(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createCustomField(
      organizationId,
      createCustomFieldBodySchema.parse(req.body)
    ),
    201
  )
}
export async function retrieveCustomField(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveCustomField(organizationId, id)
  )
}
export async function updateCustomField(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateCustomField(
      organizationId,
      id,
      updateCustomFieldBodySchema.parse(req.body)
    )
  )
}
export async function removeCustomField(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeCustomField(organizationId, id)
  )
}

export async function listPresets(_req: Request, res: Response) {
  return sendProjectsResult(res, { data: service.listPresets(), error: null })
}
export async function applyPreset(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { key } = applyPresetBodySchema.parse(req.body)
  return sendProjectsResult(res, await service.applyPreset(organizationId, key))
}
export async function listCustomFieldValues(req: Request, res: Response) {
  const { organizationId, issueRef } = issueParamsSchema.parse(req.params)
  const issue = await service.resolveIssueForCustomFields(
    organizationId,
    issueRef
  )
  return sendProjectsList(
    res,
    issue,
    `/v1/organizations/${organizationId}/issues/${issueRef}/custom-field-values`
  )
}
export async function setCustomFieldValue(req: Request, res: Response) {
  const { organizationId, issueRef } = issueParamsSchema.parse(req.params)
  const body = setCustomFieldValueBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.setCustomFieldValue(organizationId, issueRef, body)
  )
}
export async function clearCustomFieldValue(req: Request, res: Response) {
  const { organizationId, issueRef, id } = customFieldValueParamsSchema.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await service.clearCustomFieldValue(organizationId, issueRef, id)
  )
}

export async function setGoalVisibility(req: Request, res: Response) {
  const { organizationId, id } = resourceParamsSchema.parse(req.params)
  const { clientVisible } = goalVisibilityBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.setGoalVisibility(organizationId, id, clientVisible)
  )
}
