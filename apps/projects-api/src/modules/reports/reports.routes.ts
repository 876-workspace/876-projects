import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './reports.controller.js'

export function createReportsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/reports/ai-delivery/results',
    [requireInternalKey, requireModules('reports')],
    controller.getAiResults
  )

  router.get(
    '/reports/ai-delivery/overview',
    [requireInternalKey, requireModules('reports')],
    controller.getAiOverview
  )
  router.get(
    '/reports/ai-delivery/usage/:dimension',
    [requireInternalKey, requireModules('reports')],
    controller.getAiUsage
  )
  router.get(
    '/reports/ai-delivery/orchestration',
    [requireInternalKey, requireModules('reports')],
    controller.getAiOrchestration
  )
  router.get(
    '/reports/ai-delivery/retries',
    [requireInternalKey, requireModules('reports')],
    controller.getAiRetries
  )

  router.get(
    '/reports/work',
    [requireInternalKey, requireModules('reports')],
    controller.getWorkReport
  )
  router.get(
    '/reports/health',
    [requireInternalKey, requireModules('reports')],
    controller.getHealthReport
  )
  router.get(
    '/reports/time',
    [requireInternalKey, requireModules('reports')],
    controller.getTimeReport
  )
  router.get(
    '/reports/budget-variance',
    [requireInternalKey, requireModules('reports')],
    controller.getBudgetVarianceReport
  )
  router.get(
    '/reports/workload',
    [requireInternalKey, requireModules('reports')],
    controller.getWorkloadReport
  )
  router.get(
    '/capacity',
    [requireInternalKey, requireModules('projects')],
    controller.listCapacities
  )
  router.post(
    '/capacity',
    [requireInternalKey, requireModules('projects')],
    controller.createCapacity
  )
  router.patch(
    '/capacity/:capacityId',
    [requireInternalKey, requireModules('projects')],
    controller.updateCapacity
  )
  router.delete(
    '/capacity/:capacityId',
    [requireInternalKey, requireModules('projects')],
    controller.removeCapacity
  )

  return router
}
