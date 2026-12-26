import { Router, type Request, type Response } from 'express'
import {
  aiCatalogFamilyUpdateInputSchema,
  aiCatalogModelUpdateInputSchema,
} from '@876/projects/contracts'

import { requireInternalKey } from '../../http/internal-auth.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import {
  AI_CATALOG_SYNC_ADVISORY_LOCK_KEY,
  runIsolatedStep,
  withSessionAdvisoryLock,
  type AdvisoryLockRunner,
} from './ai-catalog.sync-job.js'
import type { ExactReconciliationTotals } from './ai-catalog.reconciliation.js'
import {
  platformCatalogEntryParamsSchema,
  platformSyncRunsQuerySchema,
} from './ai-catalog.schemas.js'
import * as service from './ai-catalog.service.js'
import {
  syncExtraRates,
  type ExtraRatesSummary,
} from './sources/extra-rates.js'
import {
  syncModelsDevCatalog,
  type ModelsDevSyncSummary,
} from './sources/models-dev.sync.js'
import {
  syncOpenRouterCatalog,
  type OpenRouterSyncSummary,
} from './sources/openrouter.sync.js'

async function requirePlatformManage(req: Request, res: Response) {
  const principal = await authorizeProjectsScope(
    req,
    'projects.platform.manage'
  )
  if (!principal.ok) {
    sendProjectsError(res, 'projects/forbidden')
    return false
  }
  return true
}

export function createPlatformAiCatalogRouter(deps?: {
  withLock?: AdvisoryLockRunner
  runModelsDevSync?: () => Promise<ModelsDevSyncSummary>
  runOpenRouterSync?: () => Promise<OpenRouterSyncSummary>
  runExtraRates?: () => Promise<ExtraRatesSummary>
}): Router {
  const router = Router()
  const withLock = deps?.withLock ?? withSessionAdvisoryLock
  const runModelsDevSync =
    deps?.runModelsDevSync ?? (() => syncModelsDevCatalog({ apply: true }))
  const runOpenRouterSync =
    deps?.runOpenRouterSync ?? (() => syncOpenRouterCatalog({ apply: true }))
  const runExtraRates = deps?.runExtraRates ?? (() => syncExtraRates())

  router.post('/ai-catalog/sync', requireInternalKey, async (req, res) => {
    if (!(await requirePlatformManage(req, res))) return

    const outcome = await withLock(
      AI_CATALOG_SYNC_ADVISORY_LOCK_KEY,
      async () => {
        const modelsDev = await runModelsDevSync()
        const openRouter = await runOpenRouterSync()
        const runs = [modelsDev, openRouter]
        const reconciliation: ExactReconciliationTotals = {
          examined:
            modelsDev.reconciliation.examined +
            openRouter.reconciliation.examined,
          resolved:
            modelsDev.reconciliation.resolved +
            openRouter.reconciliation.resolved,
          executionsUpdated:
            modelsDev.reconciliation.executionsUpdated +
            openRouter.reconciliation.executionsUpdated,
        }
        const extraRates = await runIsolatedStep(runExtraRates)
        return { runs, reconciliation, extraRates }
      }
    )

    if (!outcome.acquired) {
      return sendProjectsResult(res, {
        data: {
          object: 'ai_catalog_sync' as const,
          skipped: 'already-running' as const,
        },
        error: null,
      })
    }

    return sendProjectsResult(res, {
      data: {
        object: 'ai_catalog_sync' as const,
        runs: outcome.value.runs,
        reconciliation: outcome.value.reconciliation,
        extraRates: outcome.value.extraRates,
      },
      error: null,
    })
  })

  router.patch(
    '/ai-catalog/families/:key',
    requireInternalKey,
    async (req, res) => {
      if (!(await requirePlatformManage(req, res))) return
      const params = platformCatalogEntryParamsSchema.parse(req.params)
      const body = aiCatalogFamilyUpdateInputSchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.updatePlatformFamily(params.key, body)
      )
    }
  )

  router.patch(
    '/ai-catalog/models/:key',
    requireInternalKey,
    async (req, res) => {
      if (!(await requirePlatformManage(req, res))) return
      const params = platformCatalogEntryParamsSchema.parse(req.params)
      const body = aiCatalogModelUpdateInputSchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.updatePlatformModel(params.key, body)
      )
    }
  )

  router.get('/ai-catalog/sync-runs', requireInternalKey, async (req, res) => {
    if (!(await requirePlatformManage(req, res))) return
    const query = platformSyncRunsQuerySchema.parse(req.query)
    return sendProjectsList(
      res,
      await service.listPlatformSyncRuns(query),
      '/v1/platform/ai-catalog/sync-runs'
    )
  })

  return router
}
