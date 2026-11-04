import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './finance.controller.js'

export function createFinanceRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/projects/:projectId/billing',
    [requireInternalKey, requireModules('project-finance')],
    controller.getBilling
  )
  router.put(
    '/projects/:projectId/billing',
    [requireInternalKey, requireModules('project-finance')],
    controller.putBilling
  )
  router.get(
    '/projects/:projectId/budgets',
    [requireInternalKey, requireModules('project-finance')],
    controller.listBudgets
  )
  router.post(
    '/projects/:projectId/budgets',
    [requireInternalKey, requireModules('project-finance')],
    controller.createBudget
  )
  router.get(
    '/projects/:projectId/budgets/:budgetId',
    [requireInternalKey, requireModules('project-finance')],
    controller.retrieveBudget
  )
  router.patch(
    '/projects/:projectId/budgets/:budgetId',
    [requireInternalKey, requireModules('project-finance')],
    controller.updateBudget
  )
  router.delete(
    '/projects/:projectId/budgets/:budgetId',
    [requireInternalKey, requireModules('project-finance')],
    controller.removeBudget
  )
  router.get(
    '/projects/:projectId/rates',
    [requireInternalKey, requireModules('project-finance')],
    controller.listRates
  )
  router.post(
    '/projects/:projectId/rates',
    [requireInternalKey, requireModules('project-finance')],
    controller.createRate
  )
  router.get(
    '/projects/:projectId/rates/:rateId',
    [requireInternalKey, requireModules('project-finance')],
    controller.retrieveRate
  )
  router.patch(
    '/projects/:projectId/rates/:rateId',
    [requireInternalKey, requireModules('project-finance')],
    controller.updateRate
  )
  router.delete(
    '/projects/:projectId/rates/:rateId',
    [requireInternalKey, requireModules('project-finance')],
    controller.removeRate
  )
  router.get(
    '/projects/:projectId/financial-summary',
    [requireInternalKey, requireModules('project-finance')],
    controller.getFinancialSummary
  )
  router.post(
    '/projects/:projectId/invoice-drafts',
    [requireInternalKey, requireModules('project-finance')],
    controller.createInvoiceDraft
  )

  return router
}
