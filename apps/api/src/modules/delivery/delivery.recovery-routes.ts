import { Router } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { interruptAbandonedRuns } from './delivery.recovery-service.js'

export function createDeliveryRecoveryInternalRouter() {
  const router = Router()
  router.get(
    '/delivery/reconcile',
    requireInternalKeyOrCron,
    async (_req, res) => {
      res.json({ data: await interruptAbandonedRuns(), error: null })
    }
  )
  return router
}
