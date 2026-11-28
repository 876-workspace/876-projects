import { Router, type Request } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { guardIssue, guardRun } from '../delivery/delivery.access.js'
import { requireProjectAccessVia } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './run-task.controller.js'
import * as repository from './run-task.repository.js'

async function projectIdForRunTask(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const task = await repository.retrieveTask(
    tenant.id,
    String(req.params.taskId ?? '')
  )
  return task?.projectId ?? null
}

export function createRunTaskRouter(): Router {
  const router = Router({ mergeParams: true })
  const guardTask = requireProjectAccessVia(projectIdForRunTask)
  router.get(
    '/delivery/issues/:issueRef/tasks',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.listIssueTasks
  )
  router.post(
    '/delivery/issues/:issueRef/tasks',
    [requireInternalKey, requireModules('delivery'), guardIssue],
    controller.createIssueTask
  )

  router.get(
    '/delivery/runs/:runId/tasks',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listTasks
  )
  router.post(
    '/delivery/runs/:runId/tasks',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createTask
  )
  router.get(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery'), guardTask],
    controller.retrieveTask
  )
  router.get(
    '/delivery/tasks/:taskId/attempts',
    [requireInternalKey, requireModules('delivery'), guardTask],
    controller.listAttempts
  )
  router.patch(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery'), guardTask],
    controller.updateTask
  )
  router.delete(
    '/delivery/tasks/:taskId',
    [requireInternalKey, requireModules('delivery'), guardTask],
    controller.deleteTask
  )

  return router
}
