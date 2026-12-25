import { readAccountsConfig } from './daemon/accounts.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import { resolveHarnessModels } from './daemon/preflight.js'
import type { HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import { type HarnessId } from './harness.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import {
  launchableModels,
  loadCatalog,
  type CatalogModel,
} from './model-catalog.js'

export const MODELS_USAGE =
  'eight76 models [--harness <harness>] [--refresh] [--json]'

type Out = { log(message: string): void }

/** What `eight76 models --json` prints for each model. */
export type ModelListing = {
  harness: string
  id: string
  displayName: string | null
  alias: string | null
  status: CatalogModel['status']
  efforts: string[]
  runnable: boolean
  /** `tool` when only the tool reports it, `catalog+tool` when both do. */
  source: 'catalog' | 'tool' | 'catalog+tool'
}

/**
 * `eight76 models`: the AI catalog's models for this org, per harness, with
 * the family alias a launch accepts and whether this machine can run each.
 */
export async function commandModels(
  env: HostEnvironment,
  out: Out,
  argv: string[]
): Promise<number> {
  let harness: string | undefined
  let json = false
  let refresh = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--json') json = true
    else if (arg === '--refresh') refresh = true
    else if (arg === '--harness' && argv[i + 1]) harness = argv[++i]
    else if (arg.startsWith('--harness=')) harness = arg.slice(10)
    else if (arg === '--help' || arg === '-h') {
      out.log(`Usage: ${MODELS_USAGE}`)
      return 0
    } else {
      out.log(`Unknown argument ${arg}.`)
      out.log(`Usage: ${MODELS_USAGE}`)
      return 2
    }
  }
  const fail = (message: string): number => {
    out.log(json ? JSON.stringify({ ok: false, error: message }) : message)
    return 1
  }
  const api = await resolveDelegationApi(env.homeDir)
  if (!api) return fail('No credentials: run eight76 login or connect first.')
  const wanted = harness ? (launchHarnessId(harness) ?? harness) : undefined
  let models: CatalogModel[]
  try {
    models = (await loadCatalog(env.homeDir, api, { refresh })).models
  } catch (error) {
    return fail(
      `Could not read the AI catalog: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  const local = new Set<string>()
  for (const detection of await discoverHarnesses(env))
    if (detection.installed) local.add(detection.id)
  for (const instance of Object.values(
    (await readAccountsConfig(env.homeDir)).instances
  ))
    local.add(launchHarnessId(instance.harness) ?? instance.harness)

  const toolIds = new Map<string, string>()
  const wantedId = wanted ? launchHarnessId(wanted) : undefined
  if (wantedId) {
    const reported = await resolveHarnessModels(
      wantedId as HarnessId,
      undefined,
      env
    ).catch(() => null)
    for (const id of reported ?? []) {
      const key = id.toLowerCase()
      if (!toolIds.has(key)) toolIds.set(key, id)
    }
  }
  const catalogRows: ModelListing[] = [
    ...new Set(models.map((model) => model.harness)),
  ]
    .sort()
    .filter((name) => !wanted || name === wanted)
    .flatMap((name) =>
      launchableModels(models, name).map((model) => ({
        harness: name,
        id: model.id,
        displayName: model.displayName,
        alias: model.alias,
        status: model.status,
        efforts: model.efforts,
        runnable: local.has(name),
        source: (toolIds.has(model.id.toLowerCase())
          ? 'catalog+tool'
          : 'catalog') as ModelListing['source'],
      }))
    )
  const catalogIds = new Set(catalogRows.map((row) => row.id.toLowerCase()))
  const toolOnly: ModelListing[] =
    wanted && wantedId
      ? [...toolIds.entries()]
          .filter(([key]) => !catalogIds.has(key))
          .sort(([, left], [, right]) => left.localeCompare(right))
          .map(([, id]) => ({
            harness: wanted,
            id,
            displayName: null,
            alias: null,
            status: 'active' as const,
            efforts: [],
            runnable: local.has(wanted),
            source: 'tool' as const,
          }))
      : []
  const listing = [...catalogRows, ...toolOnly]
  if (json) {
    out.log(JSON.stringify({ ok: true, models: listing }, null, 2))
    return 0
  }
  if (!listing.length) {
    out.log(
      wanted
        ? `No models for harness ${wanted}.`
        : 'The AI catalog has no models for this organization.'
    )
    return 0
  }
  let current = ''
  for (const row of listing) {
    if (row.harness !== current) {
      current = row.harness
      out.log(
        `${current}${row.runnable ? '' : ' (not runnable on this machine)'}`
      )
    }
    const fromTool =
      row.source === 'tool'
        ? '  from the tool'
        : row.source === 'catalog+tool'
          ? '  from the catalog and the tool'
          : ''
    out.log(
      `  ${row.id}  alias=${row.alias ?? '-'}  efforts=${row.efforts.join(',') || '-'}${row.status === 'active' ? '' : `  [${row.status}]`}${row.displayName ? `  ${row.displayName}` : ''}${fromTool}`
    )
  }
  return 0
}
