import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { issueTeamAuthorization } from '../issues/issue-team-authorization.js'
import * as controller from './reports.controller.js'

export function createReportsRouter(): Router {
  const router = Router({ mergeParams: true })
  const teamRead = issueTeamAuthorization()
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
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getWorkReport
  )
  router.get(
    '/reports/health',
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getHealthReport
  )
  router.get(
    '/reports/time',
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getTimeReport
  )
  router.get(
    '/reports/budget-variance',
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getBudgetVarianceReport
  )
  router.get(
    '/reports/workload',
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getWorkloadReport
  )
  router.get(
    '/reports/delivery',
    [requireInternalKey, requireModules('reports'), teamRead],
    controller.getDeliveryReport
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
