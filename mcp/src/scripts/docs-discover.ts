/**
 * pnpm docs:discover <repository-dir> [--adapters a,b] [--openapi <file>…] --out <file>
 *
 * Runs the source discovery adapters over a repository on this machine and
 * writes the contract entities, relations and unmatched lists as JSON. No
 * server, no credentials, no model calls.
 */
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { runDiscovery } from '../discovery/index.js'

export function parseDiscoverArgs(argv: readonly string[]) {
  const openapiFiles: string[] = []
  let directory: string | null = null
  let out: string | null = null
  let adapters: string[] | undefined
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!
    if (arg === '--') continue
    if (arg === '--out') out = argv[++index] ?? null
    else if (arg === '--adapters')
      adapters = (argv[++index] ?? '').split(',').filter(Boolean)
    else if (arg === '--openapi') {
      while (argv[index + 1] && !argv[index + 1]!.startsWith('--'))
        openapiFiles.push(argv[++index]!)
    } else if (!arg.startsWith('--') && directory === null) directory = arg
    else throw new Error(`Unknown argument ${arg}.`)
  }
  if (!directory || !out)
    throw new Error(
      'Usage: pnpm docs:discover <repository-dir> [--adapters typescript-sdk,express-routes,nextjs-routes,openapi] [--openapi <file>…] --out <file>'
    )
  return { directory, out, adapters, openapiFiles }
}

async function main() {
  const args = parseDiscoverArgs(process.argv.slice(2))
  const result = await runDiscovery({
    directory: resolve(args.directory),
    adapters: args.adapters,
    openapiFiles: args.openapiFiles,
  })
  await writeFile(resolve(args.out), `${JSON.stringify(result, null, 2)}\n`)
  const counts = Object.entries(result.counts)
    .map(([kind, count]) => `${kind} ${count}`)
    .join(', ')
  process.stdout.write(
    `${result.entities.length} contracts (${counts || 'none'}); ${result.unmatched.methods.length} SDK methods and ${result.unmatched.endpoints.length} endpoints unmatched; ${result.warnings.length} warnings. Wrote ${args.out}.\n`
  )
}

if (process.argv[1] && /docs-discover\.[cm]?[jt]s$/.test(process.argv[1]))
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 1
  })
