import type { Request, Response } from 'express'

import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { requestModules } from '../../http/module-access.js'
import { homeDashboardQuerySchema } from '@876/projects/contracts'
import {
  actorFromRequest,
  effectiveTeamPrincipal,
  getRequestProjectAccessScope,
} from '../software/project-access.js'
import { loadTeamAccess } from '../teams/index.js'
import * as service from './home-dashboard.service.js'
import { homeDashboardParamsSchema } from './home-dashboard.schemas.js'

export async function retrieveHomeDashboard(req: Request, res: Response) {
  const params = homeDashboardParamsSchema.parse(req.params)
  const query = homeDashboardQuerySchema.parse(req.query)
  const actor = actorFromRequest(req, res)
  const scope = getRequestProjectAccessScope(res)
  const principal = effectiveTeamPrincipal(actor)
  const [modules, teamAccess] = await Promise.all([
    requestModules(req),
    principal ? (scope?.teamAccess ?? loadTeamAccess(principal)) : undefined,
  ])
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(
    res,
    await service.retrieveHomeDashboard(params.organizationId, query, modules, {
      actor,
      scope: scope && teamAccess ? { ...scope, teamAccess } : scope,
    })
  )
}
