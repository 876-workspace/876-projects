import {
  currentUsageReadings,
  formatLimitQuantity,
  formatResetDuration,
  usageReadingAge,
} from '@876/projects/usage-ledger'

import { resolveProfileAccount } from './accounts.js'
import { accountInstance } from './observer.js'
import { readProfilesConfig, type LaunchProfileEntry } from './profiles.js'
import { mergeRows, type LedgerRow } from './usage-ledger.js'
import { readHarnessUsage } from './usage-probe.js'
import type { UsageReaderDeps } from './usage-preflight.js'

export const USAGE_REFRESH_MS = 5 * 60_000
const ACCOUNT_TIMEOUT_MS = 15_000
const MAX_CONCURRENT_READERS = 3
const nowSeconds = () => Math.floor(Date.now() / 1000)

export async function collectUsageSnapshot(deps: UsageReaderDeps, options: {
  now?: () => number
  signal?: AbortSignal
  profiles?: Record<string, LaunchProfileEntry>
} = {}) {
  const now = options.now ?? nowSeconds
  const profiles = options.profiles ?? (await readProfilesConfig(deps.host)).profiles
  const groups = new Map<string, {
    profiles: string[]
    profile: LaunchProfileEntry
    resolved: Awaited<ReturnType<typeof resolveProfileAccount>>
  }>()
  for (const [name, profile] of Object.entries(profiles)) {
    const resolved = await resolveProfileAccount(deps.host, profile, { env: process.env })
    const location = accountInstance(profile.harness, { ...process.env, ...profile.env }, deps.host.homeDir)
    const key = JSON.stringify([profile.harness, resolved.accountRef,
      resolved.instance?.t3InstanceId ?? location, profile.runtime ?? 'process'])
    const existing = groups.get(key)
    if (existing) existing.profiles.push(name)
    else groups.set(key, { profiles: [name], profile, resolved })
  }

  const entries = [...groups.values()]
  const read = deps.reader ?? readHarnessUsage
  const readings = []
  for (let i = 0; i < entries.length && !options.signal?.aborted; i += MAX_CONCURRENT_READERS) {
    const batch = entries.slice(i, i + MAX_CONCURRENT_READERS)
    readings.push(...await Promise.all(batch.map(async (entry) => {
      const { profile, resolved } = entry
      const unavailable = { ...entry, status: 'unavailable' as const, rows: [] as LedgerRow[] }
      if (profile.runtime === 't3' && !(resolved.instance?.t3InstanceId && deps.t3Source))
        return unavailable
      const deadline = AbortSignal.timeout(ACCOUNT_TIMEOUT_MS)
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
      const reading = await read({
        harness: profile.harness, model: profile.model, accountRef: resolved.accountRef,
        account: resolved.label, confidence: resolved.confidence, env: profile.env ?? {},
        apiKeyEnv: resolved.instance?.apiKeyEnv, t3InstanceId: resolved.instance?.t3InstanceId,
      }, { ...deps, now: now(), timeoutMs: ACCOUNT_TIMEOUT_MS, signal }).catch(() => null)
      if (!reading) return unavailable
      return Array.isArray(reading)
        ? { ...entry, status: 'read' as const, rows: reading }
        : { ...unavailable, status: 'auth-required' as const }
    })))
  }
  const cached = await deps.ledger.cached().catch(() => [])
  const observedAt = now()
  return {
    readings: readings.flatMap(({ rows }) => rows),
    snapshot: {
      generatedAt: new Date(observedAt * 1000).toISOString(),
      accounts: readings.map(({ profile, resolved, profiles, rows, status }) => {
        const windows = currentUsageReadings(mergeRows(cached.filter((row) =>
          row.harnessKey === profile.harness && row.accountRef === resolved.accountRef
        ), rows)).map((row) => ({
          ...row, ...usageReadingAge(row.observedAt, observedAt),
          ...(row.state === 'exhausted' && row.resetsAt !== null && row.resetsAt <= observedAt
            ? { state: 'unknown' as const } : {}),
        }))
        const latest = windows.reduce<number | null>((time, row) =>
          time === null ? row.observedAt : Math.max(time, row.observedAt), null)
        return {
          account: resolved.label, accountRef: resolved.accountRef, harness: profile.harness,
          profiles, status, observedAt: latest,
          ageSeconds: latest === null ? null : usageReadingAge(latest, observedAt).ageSeconds,
          stale: latest === null ? null : usageReadingAge(latest, observedAt).stale,
          windows,
        }
      }),
    },
  }
}

export function formatUsageSnapshot(snapshot: Awaited<ReturnType<typeof collectUsageSnapshot>>['snapshot']): string {
  return [
    `Quota snapshot ${snapshot.generatedAt}`,
    ...snapshot.accounts.flatMap((account) => [
      `${account.account} (${account.harness}) [${account.profiles.join(', ')}] · ${account.status}`,
      ...account.windows.map((window) =>
        `  ${window.bucket}/${window.windowKind}: ${formatLimitQuantity(window)} · ${window.state} · ${new Date(window.observedAt * 1000).toISOString()} (${formatResetDuration(window.ageSeconds)} ago${window.stale ? ', stale' : ''})`),
    ]),
    ...(snapshot.accounts.length ? [] : ['No launch profiles configured.']),
  ].join('\n')
}
