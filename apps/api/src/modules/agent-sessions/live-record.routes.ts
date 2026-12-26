import { Router, type RequestHandler } from 'express'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './live-record.controller.js'

/**
 * The live records, one level at a time. `auth` is the list every agent session
 * route takes. No delegated worker may read them.
 */
export function createLiveRecordRouter(
  auth: readonly RequestHandler[]
): Router {
  const router = Router({ mergeParams: true })
  const guards = [...auth, attachOrganizationProjectScope()]

  router.get(
    '/delivery/live/orchestrators',
    guards,
    controller.listOrchestrators
  )
  router.get(
    '/delivery/live/orchestrators/:orchestratorId',
    guards,
    controller.retrieveOrchestrator
  )
  router.get(
    '/delivery/live/orchestrators/:orchestratorId/agents',
    guards,
    controller.listAgents
  )
  router.get('/delivery/live/agents/:agentId', guards, controller.retrieveAgent)
  router.get(
    '/delivery/live/agents/:agentId/todos',
    guards,
    controller.listTodos
  )
  router.get('/delivery/live/changes', guards, controller.listChanges)
  return router
}
