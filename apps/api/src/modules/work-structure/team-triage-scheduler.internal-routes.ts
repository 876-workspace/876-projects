import { Router } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { wakeSnoozedTriage } from './team-triage.service.js'

export function createTeamTriageSchedulerRouter() {
  const router = Router()
  router.get('/triage/wake', requireInternalKeyOrCron, async (_req, res) => {
    res.json({ data: await wakeSnoozedTriage(), error: null })
  })
  return router
}
