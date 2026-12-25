import {
  LAYOUT_SURFACES,
  saveDashboardLayoutSchema,
} from '@876/projects/contracts'
import type { Request, Response } from 'express'
import { z } from 'zod'

import { requestModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { viewerFrom } from '../coordination/coordination.controller.js'
import * as service from './dashboard-layouts.service.js'

const paramsSchema = z.object({
  organizationId: z.string().min(1),
  surface: z.enum(LAYOUT_SURFACES),
})

/** Modules are resolved here; only the person and permissions are attested. */
async function actorOf(
  req: Request,
  res: Response
): Promise<service.LayoutActor | null> {
  const modules =
    getSessionPrincipal(res)?.modules ?? (await requestModules(req))
  if (!modules) return null
  const { userId, permissions } = viewerFrom(req, res)
  return { userId, permissions: permissions ?? [], modules }
}

export async function retrieve(req: Request, res: Response) {
  const { organizationId, surface } = paramsSchema.parse(req.params)
  const actor = await actorOf(req, res)
  if (!actor) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(
    res,
    await service.retrieveLayout(organizationId, surface, actor)
  )
}

export async function save(req: Request, res: Response) {
  const { organizationId, surface } = paramsSchema.parse(req.params)
  const body = saveDashboardLayoutSchema.parse(req.body)
  const actor = await actorOf(req, res)
  if (!actor) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(
    res,
    await service.saveLayout(organizationId, surface, body, actor)
  )
}

export async function reset(req: Request, res: Response) {
  const { organizationId, surface } = paramsSchema.parse(req.params)
  const actor = await actorOf(req, res)
  if (!actor) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(
    res,
    await service.resetLayout(organizationId, surface, actor)
  )
}
