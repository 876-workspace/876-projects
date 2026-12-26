import { requireWorkspaceExport } from '../tenants/export-policy.js'
import {
  reportQueryFromSearchParams,
  reportRunQuerySchema,
  type ReportRunQuery,
} from '@876/projects/reports'
import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'
import { requestModules } from '../../http/module-access.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  actorFromRequest,
  canReadSharedScope,
  getRequestProjectAccessScope,
  moneyViewerOf,
  readableTeamIdsFor,
} from '../software/project-access.js'
import * as runService from './reports.run.service.js'
import * as service from './reports.service.js'
import {
  capacityParamsSchema,
  createCapacityBodySchema,
  listCapacitiesQuerySchema,
  organizationParamsSchema,
  updateCapacityBodySchema,
} from './reports.schemas.js'

async function modulesOf(req: Request, res: Response) {
  return getSessionPrincipal(res)?.modules ?? (await requestModules(req))
}

/** What the caller may read: the same limits as a metric query. */
async function accessOf(req: Request, res: Response) {
  const scope = getRequestProjectAccessScope(res)
  const actor = actorFromRequest(req, res)
  const readable =
    scope !== null && !scope.unrestricted
      ? {
          projectIds: [...scope.readableIds],
          allowShared: canReadSharedScope(actor),
          teamIds: await readableTeamIdsFor(actor),
        }
      : null
  return {
    readable,
    money: moneyViewerOf(actor),
    permissions: getSessionPrincipal(res)?.permissions ?? null,
  }
}

/** A user scope in a signed-in session may only name that user. */
function readsOtherUser(res: Response, query: ReportRunQuery): boolean {
  const principal = getSessionPrincipal(res)
  return Boolean(
    principal &&
    query.scope.type === 'user' &&
    query.scope.id !== principal.userId
  )
}

export async function listReportDefinitions(req: Request, res: Response) {
  organizationParamsSchema.parse(req.params)
  const modules = await modulesOf(req, res)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(res, {
    data: {
      object: 'list' as const,
      data: runService.listReportDefinitions(
        modules,
        getSessionPrincipal(res)?.permissions ?? null
      ),
    },
    error: null,
  })
}

export async function runReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = reportRunQuerySchema.parse(req.body)
  if (readsOtherUser(res, query))
    return sendProjectsError(res, 'projects/forbidden')
  const modules = await modulesOf(req, res)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  return sendProjectsResult(
    res,
    await runService.runReport(
      params.organizationId,
      query,
      modules,
      await accessOf(req, res)
    )
  )
}

export async function exportReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  if (!(await requireWorkspaceExport(req, res, params.organizationId))) return
  const query = reportQueryFromSearchParams(req.query)
  if (!query)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'query',
        description: 'The export parameters are not a report query.',
      }),
    })
  if (readsOtherUser(res, query))
    return sendProjectsError(res, 'projects/forbidden')
  const modules = await modulesOf(req, res)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  const result = await runService.exportReport(
    params.organizationId,
    query,
    modules,
    await accessOf(req, res)
  )
  if (result.error !== null) return sendProjectsResult(res, result)
  return res
    .status(200)
    .type('text/csv')
    .set('Cache-Control', 'private, no-store')
    .attachment(result.data.filename)
    .send(result.data.csv)
}

export async function listCapacities(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listCapacitiesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listCapacities(params.organizationId, query),
    `/v1/organizations/${params.organizationId}/capacity`
  )
}

export async function createCapacity(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createCapacity(
      params.organizationId,
      createCapacityBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateCapacity(req: Request, res: Response) {
  const params = capacityParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateCapacity(
      params.organizationId,
      params.capacityId,
      updateCapacityBodySchema.parse(req.body)
    )
  )
}

export async function removeCapacity(req: Request, res: Response) {
  const params = capacityParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeCapacity(params.organizationId, params.capacityId)
  )
}
