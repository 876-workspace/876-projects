import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import * as service from './harness-session.service.js'
import {
  createSessionBodySchema,
  organizationSessionParamsSchema,
  sessionParamsSchema,
} from './harness-session.schemas.js'

export async function createOrResumeSession(req: Request, res: Response) {
  const params = organizationSessionParamsSchema.parse(req.params)
  const result = await service.createOrResumeSession(
    params.organizationId,
    createSessionBodySchema.parse(req.body)
  )
  if (result.error !== null) return sendProjectsResult(res, result)
  return sendProjectsResult(
    res,
    { data: result.data.session, error: null },
    result.data.created ? 201 : 200
  )
}

export async function retrieveSession(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveSession(params.organizationId, params.sessionId)
  )
}

export async function completeSession(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.completeSession(params.organizationId, params.sessionId)
  )
}
