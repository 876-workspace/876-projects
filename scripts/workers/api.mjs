#!/usr/bin/env node
/**
 * Runs the Projects API Worker locally or deploys it.
 *
 *   node scripts/workers/api.mjs <dev|deploy> [wrangler arguments]
 *
 * Two generated-client changes are needed for Workers, and both are undone
 * afterwards so the working tree keeps the Node client:
 *
 * 1. `runtime = "workerd"`: Workers cannot read the query compiler from disk.
 * 2. An empty parameterization graph. Prisma decodes the 3.7 MB graph at client
 *    construction into about 50 MB of heap, enough to push the Worker past the
 *    128 MB isolate limit, so the platform discards the isolate and every
 *    request pays the cold start. Without the graph queries are compiled
 *    uncached and behave the same.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [mode, ...wranglerArgs] = process.argv.slice(2)
if (mode !== 'dev' && mode !== 'deploy') {
  console.error('Usage: api.mjs <dev|deploy> [wrangler arguments]')
  process.exit(1)
}

const appDir = resolve(import.meta.dirname, '../../apps/api')
const schemaPath = join(appDir, 'prisma/schema/schema.prisma')
const clientPath = join(appDir, 'src/db/generated/prisma/internal/class.ts')
const runtimePattern = /(runtime\s*=\s*)"nodejs"/
const graphPattern = /config\.parameterizationSchema = \{[\s\S]*?\n\}/
const emptyGraph =
  'config.parameterizationSchema = {\n  strings: [],\n  graph: "AAAA"\n}'

function run(command, args) {
  return spawnSync(command, args, { cwd: appDir, stdio: 'inherit' }).status ?? 1
}

const generate = () => run('pnpm', ['generate'])

const schema = readFileSync(schemaPath, 'utf8')
if (!runtimePattern.test(schema)) {
  console.error(
    'Expected the Prisma generator in schema.prisma to use runtime "nodejs".'
  )
  process.exit(1)
}

// The child gets the terminal's Ctrl-C too; stay alive so the generated client is restored.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {})

let status = 0
try {
  writeFileSync(schemaPath, schema.replace(runtimePattern, '$1"workerd"'))
  status = generate()
  if (status === 0) {
    const client = readFileSync(clientPath, 'utf8')
    if (!graphPattern.test(client)) {
      console.error(
        'The generated client has no parameterization graph to remove.'
      )
      status = 1
    } else {
      writeFileSync(clientPath, client.replace(graphPattern, emptyGraph))
    }
  }
  if (status === 0)
    status = run('pnpm', ['exec', 'wrangler', mode, ...wranglerArgs])
} finally {
  writeFileSync(schemaPath, schema)
  generate()
}
process.exit(status)
