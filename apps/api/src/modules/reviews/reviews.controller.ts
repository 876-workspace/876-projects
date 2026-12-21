import type { Request, Response } from 'express'
import { z } from 'zod'
import { sendProjectsResult } from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import {
  createCorrectionSchema,
  escapedDefectRecordSchema,
  findingPatternsQuerySchema,
  modelQualityQuerySchema,
  unreviewedQuerySchema,
  executionReviewSubmitSchema,
  updateFindingSchema,
} from '@876/projects/reviews'
import * as service from './reviews.service.js'
import { runMachineScan } from './reviews.machine.js'
import * as qualityService from './reviews.quality.js'
import { recordEscapedDefect } from './reviews.escaped.js'
import * as patternsService from './reviews.patterns.js'

const routeParamSchema = z.string().min(1)

/** A path segment from the route; Express types it as a string or a list. */
function routeParam(req: Request, name: string): string {
  return routeParamSchema.parse(req.params[name])
}

function actorOf(req: Request, res: Response): service.ReviewActor {
  const delegation = res.locals.projectsDelegation
  return {
    userId:
      getSessionUserId(res) ?? (req.header('x-actor-user-id')?.trim() || null),
    executionId:
      delegation?.executionId ??
      (req.header('x-actor-execution-id')?.trim() || null),
  }
}

export async function submit(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const body = executionReviewSubmitSchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.submitExecutionReview(
    organizationId,
    actor,
    body
  )
  return sendProjectsResult(res, result)
}

const listReviewsQuery = z.object({
  execution: z.string().min(1),
})

export async function listReviews(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const query = listReviewsQuery.parse(req.query)
  const result = await service.listReviews(organizationId, query.execution)
  return sendProjectsResult(res, result)
}

const listFindingsQuery = z.object({
  execution: z.string().optional(),
  brief: z.string().optional(),
  run: z.string().optional(),
  model: z.string().optional(),
  correction: z.string().optional(),
  status: z.string().optional(),
  severity: z.string().optional(),
  category: z.string().optional(),
})

export async function listFindings(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const query = listFindingsQuery.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const readableProjectIds =
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  const result = await service.listFindings(
    organizationId,
    query,
    readableProjectIds
  )
  return sendProjectsResult(res, result)
}

export async function retrieveFinding(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const id = routeParam(req, 'id')
  const result = await service.retrieveFinding(organizationId, id)
  return sendProjectsResult(res, result)
}

export async function updateFinding(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const id = routeParam(req, 'id')
  const body = updateFindingSchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.updateFinding(organizationId, actor, id, body)
  return sendProjectsResult(res, result)
}

export async function createCorrection(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const body = createCorrectionSchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.createCorrection(organizationId, actor, body)
  return sendProjectsResult(res, result)
}

export async function classifyReport(req: Request, res: Response) {
  const organizationId = routeParam(req, 'organizationId')
  const reportId = routeParam(req, 'reportId')
  const result = await service.classifyReport(organizationId, reportId)
  return sendProjectsResult(res, result)
}

export async function quality(req: Request, res: Response) {
  const query = modelQualityQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const readableProjectIds =
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  const result = await qualityService.modelQuality(
    routeParam(req, 'organizationId'),
    query,
    readableProjectIds
  )
  return sendProjectsResult(res, result)
}

export async function unreviewed(req: Request, res: Response) {
  const query = unreviewedQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const readableProjectIds =
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  const result = await qualityService.unreviewedExecutions(
    routeParam(req, 'organizationId'),
    query,
    readableProjectIds
  )
  return sendProjectsResult(res, result)
}

export async function patterns(req: Request, res: Response) {
  const query = findingPatternsQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const readableProjectIds =
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  const result = await patternsService.findingPatterns(
    routeParam(req, 'organizationId'),
    query,
    readableProjectIds
  )
  return sendProjectsResult(res, result)
}

export async function machineScan(req: Request, res: Response) {
  const result = await runMachineScan(
    routeParam(req, 'organizationId'),
    routeParam(req, 'id')
  )
  return sendProjectsResult(res, result)
}

export async function recordEscaped(req: Request, res: Response) {
  const body = escapedDefectRecordSchema.parse(req.body)
  const result = await recordEscapedDefect(
    routeParam(req, 'organizationId'),
    actorOf(req, res),
    body
  )
  return sendProjectsResult(res, result)
}
