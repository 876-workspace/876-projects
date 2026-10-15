import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './run-task.controller.js'

export function createRunTaskRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/delivery/runs/:runId/native-checklists',
    [requireInternalKey, requireModules('delivery')],
    controller.ingestNativeChecklist
  )
  router.get(
    '/delivery/runs/:runId/native-checklists',
    [requireInternalKey, requireModules('delivery')],
    controller.listNativeChecklists
  )

  router.get(
    '/delivery/issues/:issueRef/tasks',
    [requireInternalKey, requireModules('delivery')],
    controller.listIssueTasks
  )
  router.post(
    '/delivery/issues/:issueRef/tasks',
    [requireInternalKey, requireModules('delivery')],
    controller.createIssueTask
  )

  router.get(
    '/delivery/runs/:runId/tasks',
    [requireInternalKey, requireModules('delivery')],
    controller.listTasks
  )
  router.post(
    '/delivery/runs/:runId/tasks',
    [requireInternalKey, requireModules('delivery')],
    controller.createTask
  )
  router.post(
    '/delivery/runs/:runId/tasks/sync',
    [requireInternalKey, requireModules('delivery')],
    controller.syncTasks
  )
  router.get(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveTask
  )
  router.get(
    '/delivery/tasks/:taskId/attempts',
    [requireInternalKey, requireModules('delivery')],
    controller.listAttempts
  )
  router.patch(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery')],
    controller.updateTask
  )
  router.delete(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery')],
    controller.deleteTask
  )

  return router
}
