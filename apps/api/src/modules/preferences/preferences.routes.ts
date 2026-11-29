import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './preferences.controller.js'

export function createPreferencesRouter() {
  const router = Router({ mergeParams: true })
  const guard = requireInternalKeyOrSession({})
  router.get('/preferences', guard, controller.list)
  router.get('/preferences/definitions', guard, controller.definitions)
  router.get('/preferences/:key', guard, controller.retrieve)
  router.put('/preferences/:key', guard, controller.set)
  router.delete('/preferences/:key', guard, controller.clear)
  return router
}
