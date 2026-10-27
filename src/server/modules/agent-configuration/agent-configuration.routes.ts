import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import { readAgentConfiguration } from './agent-configuration.service.js'

export function createAgentConfigurationRouter() {
  const router = Router({ mergeParams: true })
  router.get('/agent-configuration', requireInternalKey, async (req, res) => {
    const principal = res.locals.projectsAuth as { userId: null; role: string }
    return sendProjectsResult(
      res,
      await readAgentConfiguration({
        organizationId: String(req.params.organizationId),
        userId: principal.userId,
        role: principal.role,
      })
    )
  })
  return router
}
