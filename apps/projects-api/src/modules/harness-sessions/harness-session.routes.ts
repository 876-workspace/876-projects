import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireCaptureWrite } from '../agent-capture/agent-capture.auth.js'
import * as controller from './harness-session.controller.js'

export function createHarnessSessionRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/delivery/harness-sessions/:sessionId/presence/failure',
    requireInternalKey,
    controller.recordPresenceFailure
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/presence/start',
    requireInternalKey,
    controller.beginPresence
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/presence',
    requireInternalKey,
    controller.renewPresence
  )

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

  router.post(
    '/delivery/agent-artifacts/sessions',
    requireCaptureWrite,
    controller.createCaptureSession
  )
  router.post(
    '/delivery/agent-artifacts/sessions/:sessionId/complete',
    requireCaptureWrite,
    controller.completeCaptureSession
  )

  return router
}
