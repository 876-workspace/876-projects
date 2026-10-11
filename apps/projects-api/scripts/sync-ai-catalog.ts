/**
 * AI Catalogue bootstrap + sync CLI.
 *
 * Seeds the database-backed AI Runtime Catalogue from the typed bootstrap
 * dataset in `@876/projects/ai-catalog/seed`. Idempotent: safe to run
 * repeatedly, never deletes discovered rows, and never overwrites
 * higher-confidence source fields with seed values.
 *
 * Usage:
 *   pnpm --filter @876/projects-api ai-catalog:seed
 *   pnpm exec tsx -C react-server scripts/sync-ai-catalog.ts [--apply] [--source=seed]
 *
 * Default is a dry run that prints the audit summary and writes nothing;
 * --apply performs the writes and records a sync run.
 */
import { disconnectDb } from '../src/db/index.js'
import { syncBootstrapAiCatalog } from '../src/modules/ai-catalog/ai-catalog.seed.js'

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2))
  const apply = args.has('--apply')
  const source =
    [...args]
      .map((arg) => arg.match(/^--source=(.+)$/)?.[1])
      .find((value) => value !== undefined) ?? 'seed'

  if (source !== 'seed') {
    console.error(
      `Unknown catalogue source "${source}". Only "seed" is implemented.`
    )
    process.exitCode = 1
    return
  }

  try {
    const { data, error } = await syncBootstrapAiCatalog({ apply })
    if (error !== null || data === null) {
      console.error(`Catalogue sync failed: ${error?.code ?? 'unknown error'}`)
      process.exitCode = 1
      return
    }
    console.log(
      `${apply ? 'Applied' : 'Dry run'} AI catalogue seed: ` +
        `${data.modelsCreated} models created, ${data.modelsUpdated} updated, ` +
        `${data.harnessesCreated} harnesses created, ${data.harnessesUpdated} updated, ` +
        `${data.organizationsCreated} organizations created, ` +
        `${data.aliasesAdded} aliases, ${data.harnessModels} harness bindings, ` +
        `${data.conflicts} conflicts.`
    )
  } finally {
    await disconnectDb()
  }
}

await main()
