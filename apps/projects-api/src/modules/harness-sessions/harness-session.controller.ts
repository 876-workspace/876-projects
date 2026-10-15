import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import * as service from './harness-session.service.js'
import * as presence from './harness-session.presence.js'
import * as authorization from './work-authorization.service.js'
import { authorizationRecordSchema } from '@876/projects/contracts'
import { z } from 'zod'
import {
  beginPresenceBodySchema,
  renewPresenceBodySchema,
  createSessionBodySchema,
  organizationSessionParamsSchema,
  sessionParamsSchema,
  presenceFailureBodySchema,
} from './harness-session.schemas.js'

export async function recordAuthorization(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await authorization.recordAuthorization(
      params.organizationId,
      params.sessionId,
      authorizationRecordSchema.parse(req.body)
    )
  )
}

export async function currentAuthorization(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  const query = z.strictObject({ issueId: z.string().min(1) }).parse(req.query)
  return sendProjectsResult(
    res,
    await authorization.currentAuthorization(
      params.organizationId,
      params.sessionId,
      query.issueId
    )
  )
}

export async function recordPresenceFailure(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  const body = presenceFailureBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await presence.recordPresenceFailure(
      params.organizationId,
      params.sessionId,
      body.code
    )
  )
}

export async function beginPresence(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  const body = beginPresenceBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await presence.beginPresence(
      params.organizationId,
      params.sessionId,
      body.executionId
    )
  )
}

export async function renewPresence(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  const body = renewPresenceBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await presence.renewPresence(
      params.organizationId,
      params.sessionId,
      body.token
    )
  )
}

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

export async function createCaptureSession(req: Request, res: Response) {
  const params = organizationSessionParamsSchema.parse(req.params)
  const body = createSessionBodySchema.parse(req.body)
  const result = await service.createOrResumeSession(params.organizationId, {
    ...body,
    metadata: { ...(body.metadata ?? {}), captureManaged: true },
  })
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

export async function completeCaptureSession(req: Request, res: Response) {
  const params = sessionParamsSchema.parse(req.params)
  const current = await service.retrieveSession(
    params.organizationId,
    params.sessionId
  )
  if (current.error !== null) return sendProjectsResult(res, current)
  if (current.data.metadata?.captureManaged !== true)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/forbidden'),
    })
  return sendProjectsResult(
    res,
    await service.completeSession(params.organizationId, params.sessionId)
  )
}
