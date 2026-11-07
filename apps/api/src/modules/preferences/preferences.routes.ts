import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './preferences.controller.js'

export function createPreferencesRouter() {
  const router = Router({ mergeParams: true })
  router.get('/preferences', requireInternalKey, controller.list)
  router.get('/preferences/:key', requireInternalKey, controller.retrieve)
  router.put('/preferences/:key', requireInternalKey, controller.set)
  router.delete('/preferences/:key', requireInternalKey, controller.clear)
  return router
}
