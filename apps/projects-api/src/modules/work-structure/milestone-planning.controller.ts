import type { Request, Response } from 'express'
import { sendProjectsResult } from '../../http/result.js'
import * as service from './milestone-planning.service.js'
import {
  createMilestoneCriterionBodySchema,
  createMilestoneDependencyBodySchema,
  createMilestoneSectionBodySchema,
  milestonePlanningCriterionParamsSchema,
  milestonePlanningDependencyParamsSchema,
  milestonePlanningParamsSchema,
  milestonePlanningSectionParamsSchema,
  updateMilestoneCriterionBodySchema,
  updateMilestoneSectionBodySchema,
} from './milestone-planning.schemas.js'

export async function retrievePlanning(req: Request, res: Response) {
  const { organizationId, id } = milestonePlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveMilestonePlanning(organizationId, id)
  )
}

export async function createSection(req: Request, res: Response) {
  const { organizationId, id } = milestonePlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createMilestoneSection(
      organizationId,
      id,
      createMilestoneSectionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateSection(req: Request, res: Response) {
  const { organizationId, id, sectionId } =
    milestonePlanningSectionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateMilestoneSection(
      organizationId,
      id,
      sectionId,
      updateMilestoneSectionBodySchema.parse(req.body)
    )
  )
}

export async function deleteSection(req: Request, res: Response) {
  const { organizationId, id, sectionId } =
    milestonePlanningSectionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteMilestoneSection(organizationId, id, sectionId)
  )
}

export async function createCriterion(req: Request, res: Response) {
  const { organizationId, id } = milestonePlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createMilestoneCriterion(
      organizationId,
      id,
      createMilestoneCriterionBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateCriterion(req: Request, res: Response) {
  const { organizationId, id, criterionId } =
    milestonePlanningCriterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateMilestoneCriterion(
      organizationId,
      id,
      criterionId,
      updateMilestoneCriterionBodySchema.parse(req.body)
    )
  )
}

export async function deleteCriterion(req: Request, res: Response) {
  const { organizationId, id, criterionId } =
    milestonePlanningCriterionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteMilestoneCriterion(organizationId, id, criterionId)
  )
}

export async function createDependency(req: Request, res: Response) {
  const { organizationId, id } = milestonePlanningParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createMilestoneDependency(
      organizationId,
      id,
      createMilestoneDependencyBodySchema.parse(req.body)
    ),
    201
  )
}

export async function deleteDependency(req: Request, res: Response) {
  const { organizationId, id, dependencyId } =
    milestonePlanningDependencyParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteMilestoneDependency(organizationId, id, dependencyId)
  )
}
