import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import { homeDashboardQuerySchema } from '@876/projects/contracts'
import * as service from './home-dashboard.service.js'
import { homeDashboardParamsSchema } from './home-dashboard.schemas.js'

export async function retrieveHomeDashboard(req: Request, res: Response) {
  const params = homeDashboardParamsSchema.parse(req.params)
  const query = homeDashboardQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.retrieveHomeDashboard(params.organizationId, query)
  )
}
