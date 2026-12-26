/**
 * AI Catalogue bootstrap + upstream sync CLI.
 *
 * Usage:
 *   pnpm --filter @876/projects-api ai-catalog:seed
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=models-dev [--apply] [--file <path>]
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=openrouter [--apply] [--file <path>]
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=litellm --apply
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=all [--apply]
 *
 * Default is a dry run that prints the audit summary and writes nothing;
 * --apply performs the writes and records a sync run.
 * With --file <path> and no --apply, reads a local catalog JSON and diffs
 * against an empty catalog without connecting to the database.
 */
import { readFile } from 'node:fs/promises'

import { databaseProblems } from '../db/connection.js'

type LoadedCatalog = {
  disconnectDb: typeof import('../db/index.js').disconnectDb
  backfillCatalogLogos: typeof import('../modules/ai-catalog/ai-catalog.logo-backfill.js').backfillCatalogLogos
  syncBootstrapAiCatalog: typeof import('../modules/ai-catalog/ai-catalog.seed.js').syncBootstrapAiCatalog
  syncModelsDevCatalog: typeof import('../modules/ai-catalog/sources/models-dev.sync.js').syncModelsDevCatalog
  syncOpenRouterCatalog: typeof import('../modules/ai-catalog/sources/openrouter.sync.js').syncOpenRouterCatalog
  syncExtraRates: typeof import('../modules/ai-catalog/sources/extra-rates.js').syncExtraRates
}

let loaded: LoadedCatalog | undefined

function modules(): LoadedCatalog {
  if (!loaded) throw new Error('Catalog modules are not loaded.')
  return loaded
}

const SUPPORTED_SOURCES = new Set([
  'seed',
  'models-dev',
  'openrouter',
  'litellm',
  'all',
])

function parseArgs(argv: readonly string[]) {
  let apply = false
  let source = 'seed'
  let filePath: string | null = null

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    if (arg === '--apply') {
      apply = true
    } else if (arg.startsWith('--source=')) {
      source = arg.slice('--source='.length)
    } else if (arg === '--source' && argv[i + 1]) {
      source = argv[++i]!
    } else if (arg.startsWith('--file=')) {
      filePath = arg.slice('--file='.length)
    } else if (arg === '--file' && argv[i + 1]) {
      filePath = argv[++i]!
    }
  }

  return { apply, source, filePath }
}

async function runSeed(apply: boolean): Promise<boolean> {
  const { data, error } = await modules().syncBootstrapAiCatalog({ apply })
  if (error !== null || data === null) {
    console.error(`Catalogue seed failed: ${error?.code ?? 'unknown error'}`)
    return false
  }
  console.log(
    `${apply ? 'Applied' : 'Dry run'} AI catalogue seed: ` +
      `${data.harnessesCreated} harnesses created, ${data.harnessesUpdated} updated, ` +
      `${data.organizationsCreated} organizations created, ` +
      `${data.providersCreated} providers created, ` +
      `${data.aliasesAdded} aliases, ${data.harnessModels} harness bindings, ` +
      `${data.bindingsWaitingForModel} bindings waiting for models, ` +
      `${data.conflicts} conflicts.`
  )
  return true
}

async function runModelsDev(
  apply: boolean,
  filePath: string | null
): Promise<boolean> {
  let body: unknown
  if (filePath) {
    body = JSON.parse(await readFile(filePath, 'utf8')) as unknown
  }

  const summary = await modules().syncModelsDevCatalog({
    apply,
    ...(body !== undefined ? { body } : {}),
    skipDatabaseReads: !apply && filePath !== null,
  })

  if (summary.status === 'failed') {
    console.error(
      `models.dev catalogue sync failed (${summary.durationMs}ms): ${summary.error ?? 'unknown error'}`
    )
    return false
  }

  const c = summary.counts
  console.log(
    `${apply ? 'Applied' : 'Dry run'} models.dev sync (${summary.status}, origin=${summary.origin}, ${summary.durationMs}ms): ` +
      `organizations ${c.organizations.created} created / ${c.organizations.updated} updated, ` +
      `providers ${c.providers.created} created / ${c.providers.updated} updated, ` +
      `families ${c.families.created} created / ${c.families.updated} updated, ` +
      `models ${c.models.created} created / ${c.models.updated} updated, ` +
      `externalRefs ${c.externalRefs.created} created / ${c.externalRefs.updated} updated, ` +
      `providerModels ${c.providerModels.created} created / ${c.providerModels.updated} updated, ` +
      `${summary.unmatchedOfferings} unmatched offerings, ` +
      `${summary.conflictsCount} conflicts, ${summary.failuresCount} failures, ` +
      `${summary.reconciledObservations} reconciled observations.`
  )
  return true
}

async function runOpenRouter(
  apply: boolean,
  filePath: string | null
): Promise<boolean> {
  let body: unknown
  if (filePath) {
    body = JSON.parse(await readFile(filePath, 'utf8')) as unknown
  }

  const summary = await modules().syncOpenRouterCatalog({
    apply,
    ...(body !== undefined ? { body } : {}),
    skipDatabaseReads: !apply && filePath !== null,
  })

  if (summary.status === 'failed') {
    console.error(
      `OpenRouter catalogue sync failed (${summary.durationMs}ms): ${summary.error ?? 'unknown error'}`
    )
    return false
  }

  const c = summary.counts
  const r = summary.resolution
  const s = summary.skipped
  console.log(
    `${apply ? 'Applied' : 'Dry run'} OpenRouter sync (${summary.status}, origin=${summary.origin}, ${summary.durationMs}ms): ` +
      `resolved [providerModel=${r.byProviderModel}, externalRef=${r.byExternalRef}, huggingFace=${r.byHuggingFace}, normalizedKey=${r.byNormalizedKey}], ` +
      `created=${r.created}, ` +
      `skipped [rollingAlias=${s.rollingAlias}, batch=${s.batchVariant}, freeAliased=${s.freeVariantAliased}, freeUnmatched=${s.freeVariantUnmatched}], ` +
      `organizations ${c.organizations.created} created, ` +
      `providers ${c.providers.created} created, ` +
      `models ${c.models.created} created, ` +
      `externalRefs ${c.externalRefs.created} created / ${c.externalRefs.updated} updated, ` +
      `providerModels ${c.providerModels.created} created / ${c.providerModels.updated} updated, ` +
      `${summary.conflictsCount} conflicts, ${summary.failuresCount} failures, ` +
      `reconciled ${summary.reconciliation.resolved}/${summary.reconciliation.examined} observations (${summary.reconciliation.executionsUpdated} executions updated).`
  )
  return true
}

/** The one-hour write and search prices; they need the stored price list. */
async function runExtraRates(apply: boolean): Promise<boolean> {
  if (!apply) {
    console.log('Dry run: the LiteLLM rates are only read with --apply.')
    return true
  }
  const summary = await modules().syncExtraRates()
  console.log(
    `Applied LiteLLM rates (file ${summary.file}): ` +
      `${summary.updated} price rows filled, ${summary.replaced} replaced, ` +
      `${summary.unchanged} unchanged, ` +
      `${summary.mismatched.length} models with another input price.`
  )
  return summary.file !== 'failed'
}

async function runLogoBackfill(apply: boolean): Promise<boolean> {
  const summary = await modules().backfillCatalogLogos({ apply })
  console.log(
    `${apply ? 'Applied' : 'Dry run'} AI catalogue logo backfill: ` +
      `${summary.organizationsUpdated} organizations updated, ` +
      `${summary.providersUpdated} providers updated, ` +
      `${summary.modelsUpdated} models updated.`
  )
  return true
}

async function main(): Promise<void> {
  const { apply, source, filePath } = parseArgs(process.argv.slice(2))

  if (!SUPPORTED_SOURCES.has(source)) {
    console.error(
      `Unknown catalogue source "${source}". Supported sources: seed, models-dev, openrouter, litellm, all.`
    )
    process.exitCode = 1
    return
  }

  const problems = databaseProblems(process.env.PROJECTS_DATABASE_URL)
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem)
    process.exitCode = 1
    return
  }

  const [db, logos, seed, modelsDev, openRouter, extraRates] =
    await Promise.all([
      import('../db/index.js'),
      import('../modules/ai-catalog/ai-catalog.logo-backfill.js'),
      import('../modules/ai-catalog/ai-catalog.seed.js'),
      import('../modules/ai-catalog/sources/models-dev.sync.js'),
      import('../modules/ai-catalog/sources/openrouter.sync.js'),
      import('../modules/ai-catalog/sources/extra-rates.js'),
    ])
  loaded = {
    disconnectDb: db.disconnectDb,
    backfillCatalogLogos: logos.backfillCatalogLogos,
    syncBootstrapAiCatalog: seed.syncBootstrapAiCatalog,
    syncModelsDevCatalog: modelsDev.syncModelsDevCatalog,
    syncOpenRouterCatalog: openRouter.syncOpenRouterCatalog,
    syncExtraRates: extraRates.syncExtraRates,
  }

  // Upstream model sources run before the harness seed so harness-model
  // bindings and derived harness aliases find their canonical AiModel rows.
  const orderedSources: ReadonlyArray<() => Promise<boolean>> =
    source === 'all'
      ? [
          () => runModelsDev(apply, null),
          () => runOpenRouter(apply, null),
          // The refresh goes on when this file cannot be read.
          async () => {
            await runExtraRates(apply)
            return true
          },
          () => runSeed(apply),
          () => runLogoBackfill(apply),
        ]
      : source === 'models-dev'
        ? [() => runModelsDev(apply, filePath)]
        : source === 'openrouter'
          ? [() => runOpenRouter(apply, filePath)]
          : source === 'litellm'
            ? [() => runExtraRates(apply)]
            : [() => runSeed(apply), () => runLogoBackfill(apply)]

  try {
    for (const runStep of orderedSources) {
      const ok = await runStep()
      if (!ok) {
        process.exitCode = 1
        return
      }
    }
  } finally {
    await modules().disconnectDb()
  }
}

await main()
