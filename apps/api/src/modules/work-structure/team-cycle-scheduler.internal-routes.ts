import { Router } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { runTeamCycleScheduler } from './team-cycle-scheduler.service.js'

export function createTeamCycleSchedulerRouter() {
  const router = Router()
  router.get('/cycles/schedule', requireInternalKeyOrCron, async (_req, res) => {
    res.json({ data: await runTeamCycleScheduler(), error: null })
  })
  return router
}
