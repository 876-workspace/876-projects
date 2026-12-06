/**
 * Generates the bundled gzipped models.dev catalog snapshot used when a fresh
 * installation has never synced from models.dev and the upstream fetch fails.
 *
 * Usage:
 *   pnpm --filter @876/projects-api ai-catalog:snapshot
 *   pnpm --filter @876/projects-api ai-catalog:snapshot -- --file <path>
 */
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  buildModelsDevSnapshot,
  fetchModelsDevCatalog,
} from '../modules/ai-catalog/sources/models-dev.js'

const SNAPSHOT_OUTPUT_PATH = fileURLToPath(
  new URL(
    '../modules/ai-catalog/sources/models-dev.snapshot.json.gz',
    import.meta.url
  )
)

function parseFileArg(argv: readonly string[]): string | null {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!
    if (arg.startsWith('--file=')) return arg.slice('--file='.length)
    if (arg === '--file' && argv[i + 1]) return argv[i + 1]!
  }
  return null
}

async function main(): Promise<void> {
  const filePath = parseFileArg(process.argv.slice(2))
  let body: unknown
  if (filePath) {
    body = JSON.parse(await readFile(filePath, 'utf8')) as unknown
  } else {
    const fetched = await fetchModelsDevCatalog()
    if (fetched.status !== 'ok') {
      throw new Error('Unexpected 304 response while generating snapshot')
    }
    body = fetched.body
  }

  const { snapshot, failures } = buildModelsDevSnapshot(body)
  const json = JSON.stringify(snapshot)
  const compressed = gzipSync(Buffer.from(json, 'utf8'), { level: 9 })
  await writeFile(SNAPSHOT_OUTPUT_PATH, compressed)

  const providerCount = Object.keys(snapshot.providers).length
  const modelCount = Object.keys(snapshot.models).length
  const offeringCount = Object.values(snapshot.providers).reduce(
    (sum, provider) => sum + Object.keys(provider.models).length,
    0
  )

  console.log(
    `Wrote ${SNAPSHOT_OUTPUT_PATH} (${compressed.byteLength} bytes gzipped, ` +
      `${Buffer.byteLength(json, 'utf8')} bytes raw): ` +
      `${providerCount} providers, ${modelCount} models, ${offeringCount} offerings, ` +
      `${failures.length} parse failures.`
  )
}

await main()
