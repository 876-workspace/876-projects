import { z } from 'zod'
import type { Request, Response } from 'express'
import {
  preferenceDeleteInputSchema,
  preferenceWriteInputSchema,
} from '@876/projects/preferences'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsResult, sendProjectsError } from '../../http/result.js'
import * as service from './preferences.service.js'

const params = z.object({
  organizationId: z.string(),
  key: z.string().optional(),
})
const contextQuery = z.object({
  projectId: z.string().min(1).optional(),
  teamIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : [])),
})

export async function list(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.list(
      params.parse(req.params).organizationId,
      contextQuery.parse(req.query)
    )
  )
}
export async function retrieve(req: Request, res: Response) {
  const p = params.extend({ key: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieve(
      p.organizationId,
      p.key,
      contextQuery.parse(req.query)
    )
  )
}
export async function set(req: Request, res: Response) {
  const decision = await authorizeProjectsScope(req, 'projects.platform.manage')
  if (!decision.ok) return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ key: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.set(
      p.organizationId,
      p.key,
      preferenceWriteInputSchema.parse(req.body),
      decision.principal.appId
    )
  )
}
export async function clear(req: Request, res: Response) {
  const decision = await authorizeProjectsScope(req, 'projects.platform.manage')
  if (!decision.ok) return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ key: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.clear(
      p.organizationId,
      p.key,
      preferenceDeleteInputSchema.parse(req.query)
    )
  )
}
