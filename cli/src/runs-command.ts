import type { CloseFinishedRunOutcome } from '@876/projects'
import type { CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import { resolveDelegationApi } from './daemon/delegations.js'

const USAGE = 'Usage: eight76 runs close-finished [--dry-run] [--limit <n>]'
const PAGE_SIZE = 25

type RunsApi = Pick<
  NonNullable<Awaited<ReturnType<typeof resolveDelegationApi>>>,
  'organizationId' | 'projects'
>

function describeOutcome(run: CloseFinishedRunOutcome, dryRun: boolean) {
  const what =
    run.action === 'open'
      ? `open: ${run.reason}${run.ids.length ? ` (${run.ids.join(', ')})` : ''}`
      : dryRun
        ? `would be ${run.action}`
        : run.action
  return `${run.issueKey} ${run.runId} ${what}`
}

/** `eight76 runs close-finished`: closes every open Run that is finished. */
export async function commandRuns(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  resolveApi: (
    homeDir: string
  ) => Promise<RunsApi | null> = resolveDelegationApi
): Promise<number> {
  const [command, ...rest] = args
  let dryRun = false
  let limit = Number.POSITIVE_INFINITY
  let valid = command === 'close-finished'
  for (let index = 0; index < rest.length; index += 1) {
    if (rest[index] === '--dry-run') dryRun = true
    else if (
      rest[index] === '--limit' &&
      /^[1-9]\d*$/.test(rest[index + 1] ?? '')
    )
      limit = Number(rest[++index])
    // A mistyped flag must never turn a preview into a real run.
    else valid = false
  }
  if (!valid) {
    out.log(USAGE)
    return 2
  }
  const api = await resolveApi(env.homeDir)
  if (!api) {
    out.log('Projects credentials unavailable. Run eight76 login.')
    return 1
  }

  let seen = 0
  let closed = 0
  let cursor: string | undefined
  do {
    const page = await api.projects.delivery.runs.closeFinished(
      api.organizationId,
      {
        dryRun,
        limit: Math.min(PAGE_SIZE, limit - seen),
        ...(cursor ? { cursor } : {}),
      }
    )
    if (page.error) {
      out.log(`Could not close finished Runs: ${page.error.message}`)
      return 1
    }
    for (const run of page.data.runs) {
      out.log(describeOutcome(run, dryRun))
      if (run.action !== 'open') closed += 1
    }
    seen += page.data.runs.length
    cursor = page.data.nextCursor ?? undefined
  } while (cursor && seen < limit)

  out.log(
    `${seen} open Run(s): ${closed} ${dryRun ? 'would close' : 'closed'}, ${seen - closed} left open.${cursor ? ' More remain past --limit.' : ''}`
  )
  return 0
}
