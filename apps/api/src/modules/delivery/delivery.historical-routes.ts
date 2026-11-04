import { Router } from 'express'
import { z } from 'zod'
import { requireInternalKey } from '../../http/internal-auth.js'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsResult, sendProjectsError } from '../../http/result.js'
import {
  historicalReconciliationSchema,
  reconcileHistoricalRun,
} from './delivery.historical.js'

export function createHistoricalReconciliationRouter() {
  const router = Router({ mergeParams: true })
  router.post(
    '/delivery/runs/:runId/reconcile-historical',
    requireInternalKey,
    async (req, res) => {
      const principal = await authorizeProjectsScope(
        req,
        'projects.platform.manage'
      )
      if (!principal.ok) return sendProjectsError(res, 'projects/forbidden')
      const params = z
        .object({ organizationId: z.string(), runId: z.string() })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await reconcileHistoricalRun(
          params.organizationId,
          params.runId,
          historicalReconciliationSchema.parse(req.body),
          principal.principal.appId
        )
      )
    }
  )
  return router
}
