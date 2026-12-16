import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import { readAgentConfiguration } from './agent-configuration.service.js'
import { agentRoutingPolicySchema } from '@876/projects/agent-configuration'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { readRouting, updateRouting } from './agent-routing.service.js'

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
  router.get('/agent-routing', requireInternalKey, async (req, res) =>
    sendProjectsResult(
      res,
      await readRouting(String(req.params.organizationId))
    )
  )
  router.put(
    '/agent-routing',
    requireInternalKeyOrSession({
      permission: 'settings.edit',
      module: 'agent-routing',
    }),
    async (req, res) =>
      sendProjectsResult(
        res,
        await updateRouting(
          String(req.params.organizationId),
          agentRoutingPolicySchema.parse(req.body)
        )
      )
  )
  return router
}
