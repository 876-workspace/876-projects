import { pool } from '../../db/index.js'
import { bindNewClaudeModels } from './ai-catalog.claude-bindings.js'
import type { ClaudeBindingSummary } from './ai-catalog.claude-bindings.js'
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

// Fixed 64-bit Postgres session advisory lock key reserved for the scheduled
// AI catalog sync (the Worker cron and GET /internal/ai-catalog/sync).
// Distinct from the transaction lock (789, 1) used by withCatalogTransaction.
export const AI_CATALOG_SYNC_ADVISORY_LOCK_KEY = 876_002_001n

export type AdvisoryLockRunner = <T>(
  lockKey: bigint,
  work: () => Promise<T>
) => Promise<{ acquired: false } | { acquired: true; value: T }>

export type SyncStepResult<T> =
  | { status: 'succeeded'; summary: T; error: null }
  | { status: 'failed'; summary: null; error: string }

export async function runIsolatedStep<T>(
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

export type AiCatalogSyncDeps = {
  withLock?: AdvisoryLockRunner
  runBackfill?: typeof backfillCatalogExecutions
  runModelsDevSync?: () => Promise<ModelsDevSyncSummary>
  runOpenRouterSync?: () => Promise<OpenRouterSyncSummary>
  runExtraRates?: () => Promise<ExtraRatesSummary>
  runClaudeBindings?: () => Promise<ClaudeBindingSummary>
  runSeedPlans?: () => Promise<AiCatalogPlanSeedSummary>
  runLogoBackfill?: () => Promise<BackfillCatalogLogosSummary>
}

export type AiCatalogSyncOutcome = {
  runs: (ModelsDevSyncSummary | OpenRouterSyncSummary)[]
  reconciliation: ExactReconciliationTotals
  extraRates: SyncStepResult<ExtraRatesSummary>
  claudeBindings: SyncStepResult<ClaudeBindingSummary>
  plans: SyncStepResult<AiCatalogPlanSeedSummary>
  logos: SyncStepResult<BackfillCatalogLogosSummary>
  backfill: Awaited<ReturnType<typeof backfillCatalogExecutions>>
}

/**
 * The scheduled catalog sync: models.dev, OpenRouter, the rates that neither
 * has, Claude harness bindings for models those added, shared plans, logos and
 * the execution backfill.
 * Both the Worker cron and the internal route run it, and it holds the
 * session advisory lock so overlapping runs skip.
 */
export async function runAiCatalogSync(
  deps: AiCatalogSyncDeps = {}
): Promise<
  { acquired: false } | { acquired: true; value: AiCatalogSyncOutcome }
> {
  const withLock = deps.withLock ?? withSessionAdvisoryLock
  const runBackfill = deps.runBackfill ?? backfillCatalogExecutions
  const runModelsDevSync =
    deps.runModelsDevSync ?? (() => syncModelsDevCatalog({ apply: true }))
  const runOpenRouterSync =
    deps.runOpenRouterSync ?? (() => syncOpenRouterCatalog({ apply: true }))
  const runExtraRates = deps.runExtraRates ?? (() => syncExtraRates())
  const runClaudeBindings = deps.runClaudeBindings ?? bindNewClaudeModels
  const runSeedPlans =
    deps.runSeedPlans ?? (() => applySeedPlans({ apply: true }))
  const runLogoBackfill =
    deps.runLogoBackfill ?? (() => backfillCatalogLogos({ apply: true }))

  return withLock(AI_CATALOG_SYNC_ADVISORY_LOCK_KEY, async () => {
    const modelsDev = await runModelsDevSync()
    const openRouter = await runOpenRouterSync()
    const runs = [modelsDev, openRouter]
    const reconciliation: ExactReconciliationTotals = {
      examined:
        modelsDev.reconciliation.examined + openRouter.reconciliation.examined,
      resolved:
        modelsDev.reconciliation.resolved + openRouter.reconciliation.resolved,
      executionsUpdated:
        modelsDev.reconciliation.executionsUpdated +
        openRouter.reconciliation.executionsUpdated,
    }
    const extraRates = await runIsolatedStep(runExtraRates)
    const claudeBindings = await runIsolatedStep(runClaudeBindings)
    const plans = await runIsolatedStep(runSeedPlans)
    const logos = await runIsolatedStep(runLogoBackfill)
    const backfill = await runBackfill()
    return {
      runs,
      reconciliation,
      extraRates,
      claudeBindings,
      plans,
      logos,
      backfill,
    }
  })
}
