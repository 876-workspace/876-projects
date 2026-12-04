import { metricQuerySchema } from '@876/projects/metrics'
import type { Request, Response } from 'express'

import { requestModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  actorFromRequest,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
  canReadSharedScope,
} from '../software/project-access.js'
import { statisticsParamsSchema } from './statistics.schemas.js'
import * as service from './statistics.service.js'

async function modulesOf(req: Request, res: Response) {
  // The session tier already resolved effective modules; internal callers
  // resolve them once per request through the memoized module reader.
  return getSessionPrincipal(res)?.modules ?? (await requestModules(req))
}

export async function listDefinitions(req: Request, res: Response) {
  statisticsParamsSchema.parse(req.params)
  const modules = await modulesOf(req, res)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')

  return sendProjectsResult(res, {
    data: { object: 'list' as const, data: service.listDefinitions(modules) },
    error: null,
  })
}

export async function query(req: Request, res: Response) {
  const params = statisticsParamsSchema.parse(req.params)
  const body = metricQuerySchema.parse(req.body)
  const principal = getSessionPrincipal(res)
  if (
    body.scope.type === 'user' &&
    principal &&
    body.scope.id !== principal.userId
  )
    return sendProjectsError(res, 'projects/forbidden')
  const modules = await modulesOf(req, res)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')

  const scope = getRequestProjectAccessScope(res)
  const actor = actorFromRequest(req, res)
  const restricted = scope !== null && !scope.unrestricted
  const readable = restricted
    ? {
        projectIds: [...scope.readableIds],
        allowShared: canReadSharedScope(actor),
        teamIds: await readableTeamIdsFor(actor),
      }
    : null

  return sendProjectsResult(
    res,
    await service.queryMetrics(params.organizationId, body, modules, {
      readable,
      permissions: principal?.permissions ?? null,
    })
  )
}
