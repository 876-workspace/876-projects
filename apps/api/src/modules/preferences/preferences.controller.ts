import { z } from 'zod'
import type { Request, Response } from 'express'
import {
  preferenceDeleteInputSchema,
  preferenceWriteInputSchema,
} from '@876/projects/preferences'
import { getSessionUserId } from '../../http/session-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import * as service from './preferences.service.js'

const params = z.object({
  organizationId: z.string(),
  key: z.string().optional(),
})
const commaList = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').filter(Boolean) : []))
const contextQuery = z.object({
  projectId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  keys: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : undefined)),
  teamIds: commaList,
})

function actorOf(req: Request, res: Response): service.PreferenceActor {
  return {
    userId:
      getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null,
    permissions: (req.header('x-actor-permissions') ?? '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean),
    appId: res.locals.projectsAuth?.role === 'service' ? 'service' : null,
  }
}

export async function list(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.list(
      params.parse(req.params).organizationId,
      contextQuery.parse(req.query),
      actorOf(req, res)
    )
  )
}
export async function definitions(_req: Request, res: Response) {
  return sendProjectsResult(res, service.definitions())
}
export async function retrieve(req: Request, res: Response) {
  const p = params.extend({ key: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieve(
      p.organizationId,
      p.key,
      contextQuery.parse(req.query),
      actorOf(req, res)
    )
  )
}
export async function set(req: Request, res: Response) {
  const p = params.extend({ key: z.string() }).parse(req.params)
  const { projectId, ...body } = z
    .object({ projectId: z.string().min(1).optional() })
    .passthrough()
    .parse(req.body)
  return sendProjectsResult(
    res,
    await service.set(
      p.organizationId,
      p.key,
      { ...preferenceWriteInputSchema.parse(body), projectId },
      actorOf(req, res)
    )
  )
}
export async function clear(req: Request, res: Response) {
  const p = params.extend({ key: z.string() }).parse(req.params)
  const { expectedRevision, ...scope } = z
    .object({ expectedRevision: z.coerce.number().int().positive().optional() })
    .passthrough()
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.clear(
      p.organizationId,
      p.key,
      preferenceDeleteInputSchema.parse({ ...scope, expectedRevision }),
      actorOf(req, res)
    )
  )
}
