import { sendProjectsResult } from '../../http/result.js'
import type { Request, Response } from 'express'
import { finalizeRun } from '../delivery/delivery.run-finalize.js'
import {
  blueprintBodySchema,
  blueprintParamsSchema,
  organizationParamsSchema,
  runFinalizeWorkflowBodySchema,
} from './workflows.schemas.js'
import * as service from './workflows.service.js'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'

export async function getBlueprint(req: Request, res: Response) {
  const params = blueprintParamsSchema.parse(req.params)
  const result = await service.getBlueprint(
    params.organizationId,
    params.workItemTypeId
  )
  return sendProjectsResult(res, result)
}

export async function putBlueprint(req: Request, res: Response) {
  const params = blueprintParamsSchema.parse(req.params)
  const body = blueprintBodySchema.parse(req.body)
  const result = await service.putBlueprint(
    params.organizationId,
    params.workItemTypeId,
    body
  )
  return sendProjectsResult(res, result)
}

export async function runFinalize(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const { runId, ...input } = runFinalizeWorkflowBodySchema.parse(req.body)
  const result = await finalizeRun(params.organizationId, runId, input, {
    verifiedPersonId: null,
    canReadIssue: (id) => canReadIssueForRequest(req, res, id),
  })
  return sendProjectsResult(res, result)
}
