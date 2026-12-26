import { Router, type Request, type Response } from 'express'
import { getError } from '../../http/errors.js'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import {
  runAiCatalogSync,
  type AiCatalogSyncDeps,
} from './ai-catalog.sync-job.js'

export function createAiCatalogInternalRouter(
  deps?: AiCatalogSyncDeps
): Router {
  const router = Router()

  router.get(
    '/ai-catalog/sync',
    requireInternalKeyOrCron,
    async (_req: Request, res: Response) => {
      const outcome = await runAiCatalogSync(deps)

      if (!outcome.acquired) {
        return res.status(200).json({ skipped: 'already-running' })
      }

      const { runs } = outcome.value
      if (runs.every((run) => run.status === 'failed')) {
        const error = getError('projects/internal-error')
        return res.status(error.httpStatus).json({
          error: { code: error.code, message: error.message },
          failedSources: runs.map((run) => run.source),
        })
      }

      return res.status(200).json({
        object: 'ai_catalog_sync',
        runs: outcome.value.runs,
        reconciliation: outcome.value.reconciliation,
        extraRates: outcome.value.extraRates,
        claudeBindings: outcome.value.claudeBindings,
        plans: outcome.value.plans,
        logos: outcome.value.logos,
        backfill: outcome.value.backfill,
      })
    }
  )

  return router
}
