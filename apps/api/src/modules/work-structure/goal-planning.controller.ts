import type { Request, Response } from 'express'
import { sendProjectsResult } from '../../http/result.js'
import * as service from './goal-planning.service.js'
import {
  createGoalCriterionBodySchema,
  createGoalDependencyBodySchema,
  createGoalSectionBodySchema,
  goalPlanningCriterionParamsSchema,
  goalPlanningDependencyParamsSchema,
  goalPlanningParamsSchema,
  goalPlanningSectionParamsSchema,
  updateGoalCriterionBodySchema,
  updateGoalSectionBodySchema,
} from './goal-planning.schemas.js'

export async function retrievePlanning(req: Request, res: Response) {
  const { organizationId, id } = goalPlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveGoalPlanning(organizationId, id)
  )
}

export async function createSection(req: Request, res: Response) {
  const { organizationId, id } = goalPlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createGoalSection(
      organizationId,
      id,
      createGoalSectionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateSection(req: Request, res: Response) {
  const { organizationId, id, sectionId } =
    goalPlanningSectionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateGoalSection(
      organizationId,
      id,
      sectionId,
      updateGoalSectionBodySchema.parse(req.body)
    )
  )
}

export async function deleteSection(req: Request, res: Response) {
  const { organizationId, id, sectionId } =
    goalPlanningSectionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteGoalSection(organizationId, id, sectionId)
  )
}

export async function createCriterion(req: Request, res: Response) {
  const { organizationId, id } = goalPlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createGoalCriterion(
      organizationId,
      id,
      createGoalCriterionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateCriterion(req: Request, res: Response) {
  const { organizationId, id, criterionId } =
    goalPlanningCriterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateGoalCriterion(
      organizationId,
      id,
      criterionId,
      updateGoalCriterionBodySchema.parse(req.body)
    )
  )
}

export async function deleteCriterion(req: Request, res: Response) {
  const { organizationId, id, criterionId } =
    goalPlanningCriterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteGoalCriterion(organizationId, id, criterionId)
  )
}

export async function createDependency(req: Request, res: Response) {
  const { organizationId, id } = goalPlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createGoalDependency(
      organizationId,
      id,
      createGoalDependencyBodySchema.parse(req.body)
    ),
    201
  )
}

export async function deleteDependency(req: Request, res: Response) {
  const { organizationId, id, dependencyId } =
    goalPlanningDependencyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteGoalDependency(organizationId, id, dependencyId)
  )
}
