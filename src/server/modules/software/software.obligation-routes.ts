import { Router } from 'express'
import { z } from 'zod'
import {
  requireInternalKey,
  requireInternalKeyOrCron,
} from '../../http/internal-auth.js'
import { sendProjectsResult } from '../../http/result.js'
import {
  drainObligations,
  listObligations,
} from './software.obligation-service.js'

export function createReconciliationRouter() {
  const router = Router()
  router.get(
    '/internal/reconciliation/drain',
    requireInternalKeyOrCron,
    async (_req, res) => sendProjectsResult(res, await drainObligations())
  )
  router.get(
    '/v1/organizations/:organizationId/delivery/runs/:runId/reconciliation-obligations',
    requireInternalKey,
    async (req, res) => {
      const params = z
        .object({ organizationId: z.string(), runId: z.string() })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await listObligations(params.organizationId, params.runId)
      )
    }
  )
  return router
}
