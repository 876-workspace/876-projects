import { Router } from 'express'
export { createServiceTokenRouter } from './service-token.routes.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { providers } from '../../providers/index.js'
import { createPlatformHostRouter } from './platform.routes.js'
import { createWorkspaceHostRouter } from './workspace.routes.js'
import { createAccountHostRouter } from './account.routes.js'
import { createBillingHostRouter } from './billing.routes.js'
import { createStorageHostRouter } from './storage.routes.js'
import { createTimeHostRouter } from './time.routes.js'

export function createHostServicesRouter() {
  const router = Router()
  router.use(createPlatformHostRouter())
  router.use(createWorkspaceHostRouter())
  router.use(createAccountHostRouter())
  router.use(createBillingHostRouter())
  router.use(createStorageHostRouter())
  router.use(createTimeHostRouter())
  router.get('/time/configuration', requireInternalKey, (_req, res) =>
    res.json({ data: { enabled: providers.time.enabled }, error: null })
  )
  return router
}
