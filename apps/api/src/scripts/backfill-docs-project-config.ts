/**
 * One-time idempotent backfill that creates default `projects_docs_project_configs`
 * rows for existing projects that do not yet have one.
 *
 * Existing configuration rows and documentation pages are never modified or
 * overwritten.
 *
 * Usage:
 *   pnpm --filter @876/projects-api exec tsx src/scripts/backfill-docs-project-config.ts [--apply] [--tenant <tenantId>]
 *
 * Default is a dry run that prints counts without writing.
 */
import { disconnectDb } from '../db/index.js'
import { backfillMissingProjectConfigs } from '../modules/docs/docs.project-config.repository.js'

function flagValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  return process.argv[index + 1]
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')
  const tenantId = flagValue('--tenant')
  console.log(
    `Backfill docs project configs apply=${apply}${tenantId ? ` tenantId=${tenantId}` : ''} (pass --apply to write)`
  )
  const result = await backfillMissingProjectConfigs({
    apply,
    ...(tenantId ? { tenantId } : {}),
  })
  console.log(JSON.stringify(result, null, 2))
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await disconnectDb()
  })
