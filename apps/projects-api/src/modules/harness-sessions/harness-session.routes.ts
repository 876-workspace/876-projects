import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './harness-session.controller.js'

export function createHarnessSessionRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/delivery/harness-sessions',
    requireInternalKey,
    controller.createOrResumeSession
  )
  router.get(
    '/delivery/harness-sessions/:sessionId',
    requireInternalKey,
    controller.retrieveSession
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/complete',
    requireInternalKey,
    controller.completeSession
  )

  return router
}
