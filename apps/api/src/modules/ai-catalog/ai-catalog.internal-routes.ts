import { Router, type Request, type Response } from 'express'
import { pool } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { backfillCatalogExecutions } from './ai-catalog.execution-backfill.js'
import {
  backfillCatalogLogos,
  type BackfillCatalogLogosSummary,
} from './ai-catalog.logo-backfill.js'
import type { ExactReconciliationTotals } from './ai-catalog.reconciliation.js'
import {
  applySeedPlans,
  type AiCatalogPlanSeedSummary,
} from './ai-catalog.seed.js'
import {
  syncModelsDevCatalog,
  type ModelsDevSyncSummary,
} from './sources/models-dev.sync.js'
import {
  syncOpenRouterCatalog,
  type OpenRouterSyncSummary,
} from './sources/openrouter.sync.js'

// Fixed 64-bit Postgres session advisory lock key reserved for the
// scheduled AI catalog sync endpoint (GET /internal/ai-catalog/sync).
// Distinct from the transaction lock (789, 1) used by withCatalogTransaction.
export const AI_CATALOG_SYNC_ADVISORY_LOCK_KEY = 876_002_001n

export type AdvisoryLockRunner = <T>(
  lockKey: bigint,
  work: () => Promise<T>
) => Promise<{ acquired: false } | { acquired: true; value: T }>

export type SyncStepResult<T> =
  | { status: 'succeeded'; summary: T; error: null }
  | { status: 'failed'; summary: null; error: string }

async function runIsolatedStep<T>(
  work: () => Promise<T>
): Promise<SyncStepResult<T>> {
  try {
    return { status: 'succeeded', summary: await work(), error: null }
  } catch (error) {
    return {
      status: 'failed',
      summary: null,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function withSessionAdvisoryLock<T>(
  lockKey: bigint,
  work: () => Promise<T>
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const client = await pool.connect()
  let locked = false
  try {
    const result = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1::bigint) AS locked',
      [lockKey.toString()]
    )
    locked = Boolean(result.rows[0]?.locked)
    if (!locked) return { acquired: false }
    const value = await work()
    return { acquired: true, value }
  } finally {
    try {
      if (locked) {
        await client.query('SELECT pg_advisory_unlock($1::bigint)', [
          lockKey.toString(),
        ])
      }
    } finally {
      client.release()
    }
  }
}

export function createAiCatalogInternalRouter(deps?: {
  withLock?: AdvisoryLockRunner
  runBackfill?: typeof backfillCatalogExecutions
  runModelsDevSync?: () => Promise<ModelsDevSyncSummary>
  runOpenRouterSync?: () => Promise<OpenRouterSyncSummary>
  runSeedPlans?: () => Promise<AiCatalogPlanSeedSummary>
  runLogoBackfill?: () => Promise<BackfillCatalogLogosSummary>
}): Router {
  const router = Router()
  const withLock = deps?.withLock ?? withSessionAdvisoryLock
  const runBackfill = deps?.runBackfill ?? backfillCatalogExecutions
  const runModelsDevSync =
    deps?.runModelsDevSync ?? (() => syncModelsDevCatalog({ apply: true }))
  const runOpenRouterSync =
    deps?.runOpenRouterSync ?? (() => syncOpenRouterCatalog({ apply: true }))
  const runSeedPlans =
    deps?.runSeedPlans ?? (() => applySeedPlans({ apply: true }))
  const runLogoBackfill =
    deps?.runLogoBackfill ?? (() => backfillCatalogLogos({ apply: true }))

  router.get(
    '/ai-catalog/sync',
    requireInternalKeyOrCron,
    async (_req: Request, res: Response) => {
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
          const plans = await runIsolatedStep(runSeedPlans)
          const logos = await runIsolatedStep(runLogoBackfill)
          const backfill = await runBackfill()
          return { runs, reconciliation, plans, logos, backfill }
        }
      )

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
        plans: outcome.value.plans,
        logos: outcome.value.logos,
        backfill: outcome.value.backfill,
      })
    }
  )

  return router
}
