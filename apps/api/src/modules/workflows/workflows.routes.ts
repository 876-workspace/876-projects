import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './workflows.controller.js'

export function createWorkflowsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/workflows/:workItemTypeId/blueprint',
    [requireInternalKey, requireModules('projects')],
    controller.getBlueprint
  )
  router.put(
    '/workflows/:workItemTypeId/blueprint',
    [requireInternalKey, requireModules('projects')],
    controller.putBlueprint
  )
  router.post(
    '/workflows/run.finalize',
    [requireInternalKey, requireModules('delivery')],
    controller.runFinalize
  )

  return router
}
