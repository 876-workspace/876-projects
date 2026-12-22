/**
 * `eight76 usage collect`: one turn-free usage read of every account on this
 * machine, recorded once. Scheduled scripts run it, so it is bounded: no model
 * turn, three seconds per API request and fifty seconds in all.
 */
import type { FleetStatus } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { resolveDelegationApi } from './delegations.js'
import { machineId } from './machine.js'
import {
  createUsageDependencies,
  type UsageStepDeps,
} from './usage-preflight.js'
import { collectUsageSnapshot } from './usage-snapshot.js'

/** How long one API or provider request may take. */
const REQUEST_MS = 3_000
/** Reads stop here, which leaves time to send what was read within 50 seconds. */
const READ_MS = 42_000
const PARALLEL_READS = 4

/**
 * A fetch whose requests end after `timeoutMs`. With `stopAfterFailure`, one
 * request without an answer skips the rest, so a hung API costs one wait.
 */
export function cappedFetch(
  options: {
    fetcher?: typeof fetch
    timeoutMs?: number
    stopAfterFailure?: boolean
  } = {}
): { fetch: typeof fetch; failed: () => boolean } {
  let failed = false
  const capped: typeof fetch = async (input, init) => {
    if (failed && options.stopAfterFailure)
      throw new TypeError('The 876 API did not answer earlier in this run')
    const own = init?.signal ?? (input instanceof Request ? input.signal : null)
    const cap = AbortSignal.timeout(options.timeoutMs ?? REQUEST_MS)
    try {
      return await (options.fetcher ?? fetch)(input, {
        ...init,
        signal: own ? AbortSignal.any([own, cap]) : cap,
      })
    } catch (error) {
      failed = true
      throw error
    }
  }
  return { fetch: capped, failed: () => failed }
}

type Collected = Awaited<
  ReturnType<typeof collectUsageSnapshot>
>['snapshot']['accounts'][number]

export type UsageCollectResult = {
  account: string
  accountRef: string
  harness: string
  status: 'read' | 'failed' | 'skipped'
  error: string | null
}

function outcome(
  account: Collected
): Pick<UsageCollectResult, 'status' | 'error'> {
  const failed = (error: string) => ({ status: 'failed' as const, error })
  const skipped = (error: string) => ({ status: 'skipped' as const, error })
  const last = account.lastError
  switch (account.status) {
    case 'read':
      return { status: 'read', error: null }
    case 'unsupported':
      return skipped('This harness reports no usage.')
    case 'auth-required':
      return failed('Signed out. Sign in to this account again.')
    case 'rate-limited':
      return failed(last?.message ?? 'The provider limited the read.')
    case 'failed':
      return failed(
        [last?.cause, last?.message].filter(Boolean).join(': ') ||
          'The usage read failed.'
      )
    case 'paused':
      break
  }
  switch (account.notRead) {
    case 'disabled':
      return skipped('The account is disabled.')
    case 'out-of-time':
      return failed('Not read before the time limit.')
    case 'busy':
      return failed('Another usage collection was running.')
    case 'config-required':
      return failed(`Set ${account.configRequired} on its install.`)
    default:
      return failed(
        last?.reason === 'rate-limited'
          ? 'The provider limited an earlier read and has not reopened it.'
          : 'The account was not read.'
      )
  }
}

export type UsageCollectDeps = {
  usage?: Omit<UsageStepDeps, 'now'>
  readFleet?: () => Promise<FleetStatus | null>
  now?: number
}

export async function commandUsageCollect(
  host: HostEnvironment,
  out: { log(message: string): void },
  options: { account?: string; json: boolean },
  deps: UsageCollectDeps = {}
): Promise<number> {
  const api = cappedFetch({ stopAfterFailure: true })
  let results: UsageCollectResult[] = []
  let error: string | null = null
  try {
    const connection = deps.usage
      ? null
      : await resolveDelegationApi(host.homeDir, { fetch: api.fetch })
    // Refusals the server holds must not be overwritten by a hopeful reading.
    const fleet = await (
      deps.readFleet
        ? deps.readFleet()
        : (connection?.projects.delivery.fleet
            .retrieve(connection.organizationId)
            .then((result) => result.data ?? null) ?? Promise.resolve(null))
    ).catch(() => null)
    const usage =
      deps.usage ??
      createUsageDependencies({
        host,
        machineId: await machineId(host.homeDir),
        projects: connection?.projects,
        organizationId: connection?.organizationId,
        fetch: cappedFetch().fetch,
      })
    const { snapshot } = await collectUsageSnapshot(usage, {
      now: deps.now === undefined ? undefined : () => deps.now!,
      account: options.account,
      record: true,
      onDemand: true,
      parallel: PARALLEL_READS,
      deadline: AbortSignal.timeout(READ_MS),
      serverRoutes: fleet?.suspendedRoutes,
    })
    results = snapshot.accounts.map((account) => ({
      account: account.account,
      accountRef: account.accountRef,
      harness: account.harness,
      ...outcome(account),
    }))
    if (!results.length)
      error = options.account
        ? `No account named ${options.account} is installed on this machine.`
        : 'No account is installed on this machine.'
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught)
  }
  const warning = api.failed()
    ? 'The 876 API did not answer. Readings are kept on this machine and sent by a later run.'
    : null

  if (options.json)
    out.log(JSON.stringify({ accounts: results, error, warning }, null, 2))
  else {
    for (const result of results)
      out.log(
        result.status === 'read'
          ? `${result.account}: ok`
          : `${result.account}: ${result.status} ${result.error}`
      )
    if (error) out.log(error)
    if (warning) out.log(warning)
  }
  return results.some((result) => result.status === 'read') ? 0 : 1
}
