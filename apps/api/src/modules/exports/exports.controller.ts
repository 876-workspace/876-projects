import { requireWorkspaceExport } from '../tenants/export-policy.js'
import type { Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'
import {
  actorFromRequest,
  getRequestProjectAccessScope,
} from '../software/project-access.js'
import {
  exportTimeEntriesQuerySchema,
  exportWorkItemsQuerySchema,
} from './exports.schemas.js'
import * as service from './exports.service.js'

function organizationId(req: Request): string {
  return String(req.params.organizationId ?? '')
}

export async function exportWorkItems(req: Request, res: Response) {
  if (!(await requireWorkspaceExport(req, res, organizationId(req)))) return
  const query = exportWorkItemsQuerySchema.parse(req.query)
  const result = await service.buildWorkItemsCsv(organizationId(req), query, {
    scope: getRequestProjectAccessScope(res),
    actor: actorFromRequest(req, res),
  })
  if ('error' in result) return sendProjectsError(res, result.error.code)
  res.setHeader('Cache-Control', 'private, no-store')
  return res.status(200).type('text/csv').send(result.csv)
}

export async function exportTimeEntries(req: Request, res: Response) {
  if (!(await requireWorkspaceExport(req, res, organizationId(req)))) return
  const query = exportTimeEntriesQuerySchema.parse(req.query)
  const result = await service.buildTimeEntriesCsv(organizationId(req), query, {
    scope: getRequestProjectAccessScope(res),
    actor: actorFromRequest(req, res),
  })
  if ('error' in result) return sendProjectsError(res, result.error.code)
  res.setHeader('Cache-Control', 'private, no-store')
  return res.status(200).type('text/csv').send(result.csv)
}
