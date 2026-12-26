import { Router, type Request, type Response } from 'express'

import {
  requireInternalKey,
  requireInternalKeyOrCron,
} from '../../http/internal-auth.js'
import { drainReminderOffsets } from '../calendar/index.js'
import { drainAutomation } from '../../workers/automation.js'
import { parseDrainLimit } from './automation.controller.js'
import { drainIssueTemplateSchedules } from '../templates/issue-template-schedule.service.js'

async function drain(req: Request, res: Response) {
  const limit = parseDrainLimit(req)
  const result = await drainAutomation(limit)
  const issueTemplateSchedules = await drainIssueTemplateSchedules(limit)
  const reminderOffsets = await drainReminderOffsets(limit)
  return res.json({
    data: { ...result, issueTemplateSchedules, reminderOffsets },
    error: null,
  })
}

export function createAutomationInternalRouter(): Router {
  const router = Router()

  router.post('/automation/drain', requireInternalKey, drain)
  router.get('/automation/drain', requireInternalKeyOrCron, drain)

  return router
}
