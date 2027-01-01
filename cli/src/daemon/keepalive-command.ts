import { daemonPaths } from '@876/projects/agent-daemon'
import type { ProjectsClient } from '@876/projects'
import { DEFAULT_KEEP_ALIVE_SETTINGS } from '@876/projects/accounts'

import type { HostEnvironment } from '../env.js'
import { createBucketMap, readBucketOverrides } from './buckets.js'
import { resolveDelegationApi } from './delegations.js'
import { machineId } from './machine.js'
import {
  KEEPALIVE_ALLOWED_KEY,
  KEEPALIVE_ENABLED_KEY,
  defaultOfferedModels,
  keepAliveStatus,
  listKeepAliveAccounts,
  type KeepAliveDeps,
  type KeepAliveStatusRow,
} from './keepalive.js'
import {
  createUsageDependencies,
  type UsageReaderDeps,
} from './usage-preflight.js'
import { collectUsageSnapshot } from './usage-snapshot.js'

export const KEEPALIVE_HELP = 'Usage: eight76 keepalive status [--json]'

/** Both preferences for the signed-in person; any failure reads as off. */
export function readKeepAlivePreferences(
  projects: ProjectsClient | undefined,
  organizationId: string | undefined,
  userId: string | undefined
): KeepAliveDeps['preferences'] {
  return async () => {
    if (!projects || !organizationId || !userId)
      return { allowed: false, enabled: false }
    const result = await projects.preferences.list(
      organizationId,
      { userId, keys: [KEEPALIVE_ALLOWED_KEY, KEEPALIVE_ENABLED_KEY] },
      { signal: AbortSignal.timeout(5000) }
    )
    const value = (key: string) =>
      result.data?.preferences.find((entry) => entry.key === key)?.value ===
      true
    return {
      allowed: value(KEEPALIVE_ALLOWED_KEY),
      enabled: value(KEEPALIVE_ENABLED_KEY),
    }
  }
}

/** Every account's keep-alive setting from the server; null when it cannot be read. */
export function readKeepAliveSettings(
  projects: ProjectsClient | undefined,
  organizationId: string | undefined
): KeepAliveDeps['settings'] {
  return async () => {
    if (!projects || !organizationId) return null
    const result = await projects.delivery.accounts.list(
      organizationId,
      undefined,
      {
        signal: AbortSignal.timeout(5000),
      }
    )
    if (!result.data) return null
    return new Map(
      result.data.accounts.map((account) => [
        account.accountRef,
        account.keepAlive ?? DEFAULT_KEEP_ALIVE_SETTINGS,
      ])
    )
  }
}

/** The tick's dependencies wired to the daemon's own usage reader and ledger. */
export function createKeepAliveDeps(input: {
  host: HostEnvironment
  usage: UsageReaderDeps
  stateDir?: string
  projects?: ProjectsClient
  organizationId?: string
  userId?: string
  run?: UsageReaderDeps['run']
  log?: (message: string) => void
}): KeepAliveDeps {
  const { host, usage } = input
  const stateDir = input.stateDir ?? daemonPaths(host.homeDir, process.env).dir
  const buckets =
    usage.buckets ?? createBucketMap(readBucketOverrides(host.homeDir))
  const now = () => Math.floor(Date.now() / 1000)
  return {
    now,
    stateDir,
    buckets,
    preferences: readKeepAlivePreferences(
      input.projects,
      input.organizationId,
      input.userId
    ),
    accounts: () => listKeepAliveAccounts(host),
    settings: readKeepAliveSettings(input.projects, input.organizationId),
    lease: usage.lease ?? (async () => null),
    readLedger: () => usage.ledger.read(),
    readAccount: async (account) => {
      await collectUsageSnapshot(usage, {
        routes: { [account.name]: account.route },
        record: true,
        runtimeDir: stateDir,
      })
    },
    offeredModels: defaultOfferedModels(stateDir, now),
    run: input.run ?? usage.run,
    log: input.log,
  }
}

const ago = (seconds: number, now: number): string => {
  const minutes = Math.max(0, Math.round((now - seconds) / 60))
  return minutes < 90 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`
}

export function formatKeepAliveStatus(
  rows: KeepAliveStatusRow[],
  now: number
): string {
  if (!rows.length) return 'No accounts with a ping model.'
  return rows
    .map((row) => {
      const last = row.lastPing
        ? `${ago(row.lastPing.at, now)} ${row.lastPing.outcome}${row.lastPing.pong ? ' (pong)' : ''}`
        : 'never'
      const change = row.lastPing?.change
      const used = change
        ? ` · used ${change.usedPercentBefore ?? '?'}% → ${change.usedPercentAfter ?? '?'}%`
        : ''
      return `${row.account} [${row.accountRef}] ${row.bucket}: ${row.decision.action} · ${row.decision.reason} · last ping ${last}${used}`
    })
    .join('\n')
}

export async function commandKeepAlive(
  host: HostEnvironment,
  out: { log(message: string): void },
  argv: string[],
  deps: { keepAlive?: KeepAliveDeps } = {}
): Promise<number> {
  const [command, ...flags] = argv
  if (command !== 'status' || flags.some((flag) => flag !== '--json')) {
    out.log(KEEPALIVE_HELP)
    return 2
  }
  let keepAlive = deps.keepAlive
  if (!keepAlive) {
    const connection = await resolveDelegationApi(host.homeDir).catch(
      () => null
    )
    const usage = createUsageDependencies({
      host,
      machineId: await machineId(host.homeDir).catch(() => 'local'),
      projects: connection?.projects,
      organizationId: connection?.organizationId,
    })
    keepAlive = createKeepAliveDeps({
      host,
      usage,
      projects: connection?.projects,
      organizationId: connection?.organizationId,
      userId: connection?.userId ?? undefined,
    })
  }
  const prefs = await keepAlive
    .preferences()
    .catch(() => ({ allowed: false, enabled: false }))
  const rows = await keepAliveStatus(keepAlive)
  if (flags.includes('--json')) {
    out.log(
      JSON.stringify(
        { allowed: prefs.allowed, enabled: prefs.enabled, accounts: rows },
        null,
        2
      )
    )
  } else {
    out.log(
      `Keep-alive ${prefs.allowed && prefs.enabled ? 'on' : 'off'} (organization allows: ${prefs.allowed ? 'yes' : 'no'}, you enabled: ${prefs.enabled ? 'yes' : 'no'})`
    )
    out.log(formatKeepAliveStatus(rows, keepAlive.now()))
  }
  return 0
}
