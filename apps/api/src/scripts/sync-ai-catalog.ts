/**
 * AI Catalogue bootstrap + upstream sync CLI.
 *
 * Usage:
 *   pnpm --filter @876/projects-api ai-catalog:seed
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=models-dev [--apply] [--file <path>]
 *   pnpm --filter @876/projects-api ai-catalog:sync --source=all [--apply]
 *
 * Default is a dry run that prints the audit summary and writes nothing;
 * --apply performs the writes and records a sync run.
 * With --file <path> and no --apply, reads a local catalog.json and diffs
 * against an empty catalog without connecting to the database.
 */
import { readFile } from 'node:fs/promises'
import { disconnectDb } from '../db/index.js'
import { syncBootstrapAiCatalog } from '../modules/ai-catalog/ai-catalog.seed.js'
import { syncModelsDevCatalog } from '../modules/ai-catalog/sources/models-dev.sync.js'

const SUPPORTED_SOURCES = new Set(['seed', 'models-dev', 'all'])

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
  const { data, error } = await syncBootstrapAiCatalog({ apply })
  if (error !== null || data === null) {
    console.error(`Catalogue seed failed: ${error?.code ?? 'unknown error'}`)
    return false
  }
  console.log(
    `${apply ? 'Applied' : 'Dry run'} AI catalogue seed: ` +
      `${data.modelsCreated} models created, ${data.modelsUpdated} updated, ` +
      `${data.harnessesCreated} harnesses created, ${data.harnessesUpdated} updated, ` +
      `${data.organizationsCreated} organizations created, ` +
      `${data.aliasesAdded} aliases, ${data.harnessModels} harness bindings, ` +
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

  const summary = await syncModelsDevCatalog({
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

async function main(): Promise<void> {
  const { apply, source, filePath } = parseArgs(process.argv.slice(2))

  if (!SUPPORTED_SOURCES.has(source)) {
    console.error(
      `Unknown catalogue source "${source}". Supported sources: seed, models-dev, all.`
    )
    process.exitCode = 1
    return
  }

  try {
    if (source === 'seed' || source === 'all') {
      const ok = await runSeed(apply)
      if (!ok) {
        process.exitCode = 1
        return
      }
    }
    if (source === 'models-dev' || source === 'all') {
      const ok = await runModelsDev(apply, filePath)
      if (!ok) {
        process.exitCode = 1
        return
      }
    }
  } finally {
    await disconnectDb()
  }
}

await main()
