import { createProjectsOperatorClient } from './server.js'
import { validateConfig } from './config.js'

async function main() {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--apply'))
    throw new Error('Usage: identity:backfill [--apply]')
  const config = validateConfig(process.env)
  const client = createProjectsOperatorClient(config)
  const apply = args.includes('--apply')
  let cursor: string | undefined
  const totals = { updated: 0, wouldUpdate: 0, unchanged: 0, skipped: 0 }
  for (let page = 0; page < 100; page++) {
    const result = await client.projects.backfillIdentities(
      config.organizationId,
      { limit: 100, startingAfter: cursor, apply }
    )
    if (result.error) throw new Error(result.error.code)
    for (const key of Object.keys(totals) as (keyof typeof totals)[])
      totals[key] += result.data[key]
    if (!result.data.nextCursor) {
      process.stdout.write(`${JSON.stringify({ apply, ...totals })}\n`)
      return
    }
    cursor = result.data.nextCursor
  }
  throw new Error(
    'Backfill exceeded 100 pages; resume from the last server cursor.'
  )
}
void main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Backfill failed'}\n`
  )
  process.exitCode = 1
})
