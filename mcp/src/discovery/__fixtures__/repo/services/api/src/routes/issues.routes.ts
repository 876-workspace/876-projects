import { Router } from 'express'
import { requirePermission } from '../auth.js'
import * as controller from './issues.controller.js'

export function createIssuesRouter() {
  const router = Router()
  router.get('/', requirePermission('issues.view'), controller.list)
  router.get('/:issueId', requirePermission('issues.view'), controller.retrieve)
  router.post(
    '/:issueId/close',
    requirePermission('issues.edit'),
    controller.close
  )
  return router
}
