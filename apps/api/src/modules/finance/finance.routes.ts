import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import * as controller from './finance.controller.js'

export function createFinanceRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [
    requireInternalKey,
    requireModules('project-finance'),
    requireProjectAccessByMethod,
  ]

  router.get('/projects/:projectId/billing', guard, controller.getBilling)
  router.put('/projects/:projectId/billing', guard, controller.putBilling)
  router.get('/projects/:projectId/budgets', guard, controller.listBudgets)
  router.post('/projects/:projectId/budgets', guard, controller.createBudget)
  router.get(
    '/projects/:projectId/budgets/:budgetId',
    guard,
    controller.retrieveBudget
  )
  router.patch(
    '/projects/:projectId/budgets/:budgetId',
    guard,
    controller.updateBudget
  )
  router.delete(
    '/projects/:projectId/budgets/:budgetId',
    guard,
    controller.removeBudget
  )
  router.get('/projects/:projectId/rates', guard, controller.listRates)
  router.post('/projects/:projectId/rates', guard, controller.createRate)
  router.get(
    '/projects/:projectId/rates/:rateId',
    guard,
    controller.retrieveRate
  )
  router.patch(
    '/projects/:projectId/rates/:rateId',
    guard,
    controller.updateRate
  )
  router.delete(
    '/projects/:projectId/rates/:rateId',
    guard,
    controller.removeRate
  )
  router.get(
    '/projects/:projectId/financial-summary',
    guard,
    controller.getFinancialSummary
  )
  router.post(
    '/projects/:projectId/invoice-drafts',
    guard,
    controller.createInvoiceDraft
  )

  return router
}
