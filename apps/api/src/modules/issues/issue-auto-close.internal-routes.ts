import { Router } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { closeStaleIssues } from './issue-auto-close.worker.js'

export function createIssueAutoCloseInternalRouter() {
  const router = Router()
  router.get(
    '/issues/close-stale',
    requireInternalKeyOrCron,
    async (_req, res) => {
      res.json({ data: await closeStaleIssues(), error: null })
    }
  )
  return router
}
