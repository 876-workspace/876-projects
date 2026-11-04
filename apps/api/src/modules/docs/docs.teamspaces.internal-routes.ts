import { Router, type Request, type Response } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { reconcileDocsTeamspaceBindings } from './docs.teamspace-reconciliation.js'

async function reconcile(_req: Request, res: Response) {
  return res.json({ data: await reconcileDocsTeamspaceBindings(), error: null })
}

export function createDocsTeamspacesInternalRouter() {
  const router = Router()
  router.get('/docs/teamspaces/reconcile', requireInternalKeyOrCron, reconcile)
  router.post('/docs/teamspaces/reconcile', requireInternalKeyOrCron, reconcile)
  return router
}
