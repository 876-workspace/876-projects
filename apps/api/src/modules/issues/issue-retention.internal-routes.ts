import { Router } from 'express'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { archiveRetainedIssues } from './issue-retention.worker.js'

export function createIssueRetentionInternalRouter() {
  const router = Router()
  router.get(
    '/issues/archive-retention',
    requireInternalKeyOrCron,
    async (_req, res) => {
      res.json({ data: await archiveRetainedIssues(), error: null })
    }
  )
  return router
}
