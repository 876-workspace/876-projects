import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './exports.controller.js'

export function createExportsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/work-items.csv',
    [requireInternalKey, requireModules('issues')],
    controller.exportWorkItems
  )
  router.get(
    '/time-entries.csv',
    [requireInternalKey, requireModules('time-tracking')],
    controller.exportTimeEntries
  )

  return router
}
