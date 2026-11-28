import type { Request, Response } from 'express'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  canReadSharedScope,
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as repository from './captures.repository.js'
import {
  captureParamsSchema,
  createCaptureBodySchema,
  listCapturesQuerySchema,
  organizationParamsSchema,
  promoteCaptureBodySchema,
  updateCaptureBodySchema,
} from './captures.schemas.js'
import * as service from './captures.service.js'

async function guardCaptureWrite(
  req: Request,
  res: Response,
  organizationId: string,
  captureId: string | null,
  targetProjectId?: string | null
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  try {
    const actor = await resolveProjectActor(req, res)
    if (captureId) {
      const tenant = await tenants.resolveTenant(organizationId)
      if (!tenant) {
        sendProjectsError(res, 'projects/tenant-not-found')
        return false
      }
      const existing = await repository.retrieve(tenant.id, captureId)
      if (!existing) {
        sendProjectsError(res, 'projects/capture-not-found')
        return false
      }
      if (existing.projectId) {
        const checked = await resolveProjectScope(
          organizationId,
          existing.projectId,
          actor,
          'write',
          { notFoundCode: 'projects/capture-not-found' }
        )
        if (checked.error) {
          sendProjectsResult(res, { data: null, error: checked.error })
          return false
        }
      } else if (!canReadSharedScope(actor)) {
        sendProjectsError(res, 'projects/capture-not-found')
        return false
      }
    }
    if (targetProjectId) {
      const checked = await resolveProjectScope(
        organizationId,
        targetProjectId,
        actor,
        'write'
      )
      if (checked.error) {
        sendProjectsResult(res, { data: null, error: checked.error })
        return false
      }
    } else if (!captureId && !canReadSharedScope(actor)) {
      sendProjectsError(res, 'projects/forbidden')
      return false
    }
    return true
  } catch (error) {
    if (sendAccessFailure(res, error)) return false
    throw error
  }
}

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listCapturesQuerySchema.parse(req.query)
  const result = await service.list(params.organizationId, query.status)
  const scope = getRequestProjectAccessScope(res)
  if (result.error === null && scope && !scope.unrestricted) {
    const actor = await resolveProjectActor(req, res)
    const allowShared = canReadSharedScope(actor)
    result.data = result.data.filter((capture) =>
      capture.projectId ? scope.readableIds.has(capture.projectId) : allowShared
    )
  }
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/captures`
  )
}
export async function create(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createCaptureBodySchema.parse(req.body)
  if (
    !(await guardCaptureWrite(
      req,
      res,
      params.organizationId,
      null,
      body.projectId
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.create(params.organizationId, body),
    201
  )
}
export async function update(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  const body = updateCaptureBodySchema.parse(req.body)
  if (
    !(await guardCaptureWrite(
      req,
      res,
      params.organizationId,
      params.captureId,
      body.projectId
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.update(params.organizationId, params.captureId, body)
  )
}
export async function promote(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  const body = promoteCaptureBodySchema.parse(req.body)
  if (
    !(await guardCaptureWrite(
      req,
      res,
      params.organizationId,
      params.captureId,
      body.projectId
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.promote(params.organizationId, params.captureId, body)
  )
}
export async function discard(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  if (
    !(await guardCaptureWrite(
      req,
      res,
      params.organizationId,
      params.captureId
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.discard(params.organizationId, params.captureId)
  )
}
export async function remove(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  if (
    !(await guardCaptureWrite(
      req,
      res,
      params.organizationId,
      params.captureId
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.remove(params.organizationId, params.captureId)
  )
}
