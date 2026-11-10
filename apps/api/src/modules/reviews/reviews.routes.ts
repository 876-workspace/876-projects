import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './reviews.controller.js'

export function createReviewsRouter() {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('delivery')]

  router.post('/reviews', guard, controller.submit)
  router.get('/reviews/quality', guard, controller.quality)
  router.get('/reviews/patterns', guard, controller.patterns)
  router.get('/reviews/unreviewed', guard, controller.unreviewed)
  router.post('/escaped-defects', guard, controller.recordEscaped)
  router.post('/executions/:id/machine-scan', guard, controller.machineScan)
  router.get('/reviews', guard, controller.listReviews)
  router.get('/review-findings', guard, controller.listFindings)
  router.get('/review-findings/:id', guard, controller.retrieveFinding)
  router.patch('/review-findings/:id', guard, controller.updateFinding)
  router.post('/corrections', guard, controller.createCorrection)
  router.get('/reports/:reportId/work', guard, controller.classifyReport)

  return router
}
