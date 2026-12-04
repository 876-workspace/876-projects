import { platformMetricQuerySchema } from '@876/projects/metrics'
import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import * as service from './platform-statistics.service.js'

export async function listDefinitions(_req: Request, res: Response) {
  return sendProjectsResult(res, {
    data: {
      object: 'list' as const,
      data: service.listPlatformDefinitions(),
    },
    error: null,
  })
}

export async function query(req: Request, res: Response) {
  const body = platformMetricQuerySchema.parse(req.body)

  return sendProjectsResult(res, await service.queryPlatformMetrics(body))
}
