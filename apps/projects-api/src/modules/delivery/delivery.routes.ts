import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './delivery.controller.js'

export function createDeliveryRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/delivery/module-state', requireInternalKey, controller.getModuleState)
  router.patch('/delivery/module-state', requireInternalKey, controller.setModuleState)

  router.get('/delivery/repositories', requireInternalKey, controller.listRepositories)
  router.post('/delivery/repositories', requireInternalKey, controller.createRepository)
  router.get('/delivery/repositories/:repositoryId', requireInternalKey, controller.retrieveRepository)
  router.patch('/delivery/repositories/:repositoryId', requireInternalKey, controller.updateRepository)
  router.delete('/delivery/repositories/:repositoryId', requireInternalKey, controller.deleteRepository)
  router.post(
    '/delivery/repositories/:repositoryId/projects',
    requireInternalKey,
    controller.linkProjectRepository
  )
  router.delete(
    '/delivery/repositories/:repositoryId/projects/:projectId',
    requireInternalKey,
    controller.unlinkProjectRepository
  )
  router.get(
    '/delivery/projects/:projectId/repositories',
    requireInternalKey,
    controller.listProjectRepositories
  )

  router.get('/delivery/issues/:issueRef/runs', requireInternalKey, controller.listRuns)
  router.post('/delivery/issues/:issueRef/runs', requireInternalKey, controller.createRun)
  router.get('/delivery/runs/:runId', requireInternalKey, controller.retrieveRun)
  router.patch('/delivery/runs/:runId', requireInternalKey, controller.updateRun)
  router.post('/delivery/runs/:runId/complete', requireInternalKey, controller.completeRun)
  router.get('/delivery/runs/:runId/context', requireInternalKey, controller.getRunContext)
  router.get('/delivery/runs/:runId/handoff', requireInternalKey, controller.getRunHandoff)

  router.get('/delivery/runs/:runId/steps', requireInternalKey, controller.listSteps)
  router.post('/delivery/runs/:runId/steps', requireInternalKey, controller.createStep)
  router.get('/delivery/steps/:stepId', requireInternalKey, controller.retrieveStep)
  router.patch('/delivery/steps/:stepId', requireInternalKey, controller.updateStep)
  router.delete('/delivery/steps/:stepId', requireInternalKey, controller.deleteStep)

  router.get('/delivery/runs/:runId/briefs', requireInternalKey, controller.listBriefs)
  router.post('/delivery/runs/:runId/briefs', requireInternalKey, controller.createBrief)
  router.get('/delivery/briefs/:briefId', requireInternalKey, controller.retrieveBrief)
  router.patch('/delivery/briefs/:briefId', requireInternalKey, controller.updateBrief)
  router.delete('/delivery/briefs/:briefId', requireInternalKey, controller.deleteBrief)
  router.get('/delivery/briefs/:briefId/context', requireInternalKey, controller.getBriefContext)

  router.get('/delivery/runs/:runId/dependencies', requireInternalKey, controller.listDependencies)
  router.post('/delivery/runs/:runId/dependencies', requireInternalKey, controller.createDependency)
  router.delete('/delivery/dependencies/:dependencyId', requireInternalKey, controller.deleteDependency)

  router.get('/delivery/runs/:runId/decisions', requireInternalKey, controller.listDecisions)
  router.post('/delivery/runs/:runId/decisions', requireInternalKey, controller.createDecision)
  router.get('/delivery/decisions/:decisionId', requireInternalKey, controller.retrieveDecision)
  router.patch('/delivery/decisions/:decisionId', requireInternalKey, controller.updateDecision)

  router.get('/delivery/runs/:runId/executions', requireInternalKey, controller.listExecutions)
  router.post('/delivery/runs/:runId/executions', requireInternalKey, controller.createExecution)
  router.get('/delivery/executions/:executionId', requireInternalKey, controller.retrieveExecution)
  router.patch('/delivery/executions/:executionId', requireInternalKey, controller.updateExecution)
  router.post(
    '/delivery/executions/:executionId/report',
    requireInternalKey,
    controller.submitExecutionReport
  )
  router.post(
    '/delivery/executions/:executionId/accept',
    requireInternalKey,
    controller.acceptExecution
  )

  router.get('/delivery/runs/:runId/verification-checks', requireInternalKey, controller.listChecks)
  router.post('/delivery/runs/:runId/verification-checks', requireInternalKey, controller.createCheck)
  router.get('/delivery/verification-checks/:checkId', requireInternalKey, controller.retrieveCheck)
  router.patch('/delivery/verification-checks/:checkId', requireInternalKey, controller.updateCheck)

  router.get(
    '/delivery/issues/:issueRef/acceptance-criteria',
    requireInternalKey,
    controller.listCriteria
  )
  router.post(
    '/delivery/issues/:issueRef/acceptance-criteria',
    requireInternalKey,
    controller.createCriterion
  )
  router.get('/delivery/acceptance-criteria/:criterionId', requireInternalKey, controller.retrieveCriterion)
  router.patch(
    '/delivery/acceptance-criteria/:criterionId',
    requireInternalKey,
    controller.updateCriterion
  )
  router.delete(
    '/delivery/acceptance-criteria/:criterionId',
    requireInternalKey,
    controller.deleteCriterion
  )

  return router
}
