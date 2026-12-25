import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './app-frame.controller.js'

/**
 * The optional parts of the web app's signed-in frame in one read. It takes the
 * same service credential as the routes it combines, and verifies the person's
 * session token the same way when one is sent.
 */
export function createAppFrameRouter() {
  const router = Router({ mergeParams: true })
  router.get('/app-frame', requireInternalKey, controller.retrieve)
  return router
}
