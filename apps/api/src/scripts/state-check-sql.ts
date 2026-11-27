/**
 * Prints migration SQL for state CHECK constraints from `src/db/state-checks.ts`.
 *
 *   pnpm --filter @876/projects-api db:state-checks                # every entry
 *   pnpm --filter @876/projects-api db:state-checks projects_runs.status
 *
 * Paste the output into a new migration; never edit a committed one.
 */
import { STATE_CHECKS, stateCheckSql } from '../db/state-checks.js'

const wanted = process.argv.slice(2)
const entries =
  wanted.length === 0
    ? STATE_CHECKS
    : STATE_CHECKS.filter((entry) => wanted.includes(`${entry.table}.${entry.column}`))
const unknown = wanted.filter(
  (key) => !STATE_CHECKS.some((entry) => `${entry.table}.${entry.column}` === key)
)
if (unknown.length > 0) {
  console.error(`Unknown state checks: ${unknown.join(', ')}`)
  process.exit(1)
}
process.stdout.write(`${stateCheckSql(entries)}\n`)
