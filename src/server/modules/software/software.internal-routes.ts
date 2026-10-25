import { Router, type Request, type Response } from 'express'

import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import {
  bindingHealthReport,
  BINDING_HEALTH_SCAN_LIMIT,
} from './software.binding-health.js'

function parseLimit(raw: unknown): number {
  const parsed =
    typeof raw === 'string' || typeof raw === 'number'
      ? Number.parseInt(String(raw), 10)
      : Number.NaN
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 500) return parsed
  return BINDING_HEALTH_SCAN_LIMIT
}

async function health(req: Request, res: Response) {
  const report = await bindingHealthReport(parseLimit(req.query.limit))
  return res.json({ data: report, error: null })
}

export function createSoftwareInternalRouter(): Router {
  const router = Router()
  router.get('/software/binding-health', requireInternalKeyOrCron, health)
  return router
}
