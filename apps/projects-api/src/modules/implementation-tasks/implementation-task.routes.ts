import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './implementation-task.controller.js'

export function createImplementationTaskRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/delivery/issues/:issueRef/tasks',
    requireInternalKey,
    controller.listIssueTasks
  )
  router.post(
    '/delivery/issues/:issueRef/tasks',
    requireInternalKey,
    controller.createIssueTask
  )

  router.get(
    '/delivery/runs/:runId/tasks',
    requireInternalKey,
    controller.listTasks
  )
  router.post(
    '/delivery/runs/:runId/tasks',
    requireInternalKey,
    controller.createTask
  )
  router.post(
    '/delivery/runs/:runId/tasks/sync',
    requireInternalKey,
    controller.syncTasks
  )
  router.get(
    '/delivery/tasks/:taskId',
    requireInternalKey,
    controller.retrieveTask
  )
  router.get(
    '/delivery/tasks/:taskId/attempts',
    requireInternalKey,
    controller.listAttempts
  )
  router.patch(
    '/delivery/tasks/:taskId',
    requireInternalKey,
    controller.updateTask
  )
  router.delete(
    '/delivery/tasks/:taskId',
    requireInternalKey,
    controller.deleteTask
  )

  return router
}
