import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './agent-session.controller.js'
export function createAgentSessionRouter(): Router {
  const router = Router({ mergeParams: true })
  const auth = [requireInternalKey, requireModules('delivery')]
  router.post('/delivery/agent-sessions', auth, controller.start)
  router.get('/delivery/agent-sessions', auth, controller.list)
  router.get('/delivery/agent-sessions/:sessionId', auth, controller.retrieve)
  router.get(
    '/delivery/agent-sessions/:sessionId/orchestration-status',
    auth,
    controller.orchestrationStatus
  )
  router.post(
    '/delivery/agent-sessions/:sessionId/update',
    auth,
    controller.update
  )
  router.post('/delivery/agent-sessions/:sessionId/end', auth, controller.end)
  return router
}
