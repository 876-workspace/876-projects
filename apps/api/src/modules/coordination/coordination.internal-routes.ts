import { Router, type Request, type Response } from 'express'

import {
  requireInternalKey,
  requireInternalKeyOrCron,
} from '../../http/internal-auth.js'
import { deliverWeeklyUpdateDigests } from './status-update-digest.worker.js'
import { processCadenceReminders } from './update-cadence.service.js'

async function handleReminders(_req: Request, res: Response) {
  const result = await processCadenceReminders()
  return res.json({ data: result, error: null })
}

export function createCoordinationInternalRouter(): Router {
  const router = Router()

  router.get('/updates/weekly-digest', requireInternalKeyOrCron, async (_req, res) => {
    res.json({ data: await deliverWeeklyUpdateDigests(), error: null })
  })

  router.get('/updates/reminders', requireInternalKeyOrCron, handleReminders)
  router.post('/updates/reminders', requireInternalKeyOrCron, handleReminders)

  return router
}
