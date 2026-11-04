import { Router, type Request, type Response } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { reconcileTeamGroupBindings } from './group-reconciliation.js'

async function reconcile(_req: Request, res: Response) {
  const data = await reconcileTeamGroupBindings()
  return res.json({ data, error: null })
}

export function createTeamsInternalRouter() {
  const router = Router()
  router.get(
    '/teams/group-bindings/reconcile',
    requireInternalKeyOrCron,
    reconcile
  )
  router.post(
    '/teams/group-bindings/reconcile',
    requireInternalKeyOrCron,
    reconcile
  )
  return router
}
