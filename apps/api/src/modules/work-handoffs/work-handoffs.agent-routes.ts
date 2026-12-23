import { Router } from 'express'
import { requireHandoffKey } from './work-handoffs.agent-auth.js'
import * as controller from './work-handoffs.agent-controller.js'

/**
 * What a cloud agent can call with its handoff key. The key check comes first,
 * so it also covers a path that no route below answers.
 */
export function createHandoffAgentRouter(): Router {
  const router = Router()
  router.use(requireHandoffKey)
  router.get('/', controller.readHandoff)
  router.get('/decisions', controller.readDecisions)
  router.get('/items/:item/brief', controller.readBrief)
  router.post('/items/:item/start', controller.start)
  router.post('/items/:item/update', controller.report('working'))
  router.post('/items/:item/blocked', controller.report('blocked'))
  router.post('/items/:item/finish', controller.finish)
  return router
}
