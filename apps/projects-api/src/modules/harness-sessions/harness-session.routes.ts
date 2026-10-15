import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireCaptureWrite } from '../agent-capture/agent-capture.auth.js'
import * as controller from './harness-session.controller.js'

export function createHarnessSessionRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/delivery/harness-sessions/:sessionId/authorization',
    [requireInternalKey, requireModules('delivery')],
    controller.recordAuthorization
  )
  router.get(
    '/delivery/harness-sessions/:sessionId/authorization',
    [requireInternalKey, requireModules('delivery')],
    controller.currentAuthorization
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/presence/failure',
    [requireInternalKey, requireModules('delivery')],
    controller.recordPresenceFailure
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/presence/start',
    [requireInternalKey, requireModules('delivery')],
    controller.beginPresence
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/presence',
    [requireInternalKey, requireModules('delivery')],
    controller.renewPresence
  )

  router.post(
    '/delivery/harness-sessions',
    [requireInternalKey, requireModules('delivery')],
    controller.createOrResumeSession
  )
  router.get(
    '/delivery/harness-sessions/:sessionId',
    [requireInternalKey, requireModules('delivery')],
    controller.retrieveSession
  )
  router.post(
    '/delivery/harness-sessions/:sessionId/complete',
    [requireInternalKey, requireModules('delivery')],
    controller.completeSession
  )

  router.post(
    '/delivery/agent-artifacts/sessions',
    [requireCaptureWrite, requireModules('delivery')],
    controller.createCaptureSession
  )
  router.post(
    '/delivery/agent-artifacts/sessions/:sessionId/complete',
    [requireCaptureWrite, requireModules('delivery')],
    controller.completeCaptureSession
  )

  return router
}
