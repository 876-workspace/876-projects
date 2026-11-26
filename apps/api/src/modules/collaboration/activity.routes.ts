import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireProjectAccess } from '../software/project-access.js'
import * as controller from './activity.controller.js'

export function createActivityRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/:projectId/activity',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('read'),
    ],
    controller.listProjectActivity
  )

  return router
}
