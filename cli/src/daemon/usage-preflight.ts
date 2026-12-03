import type { ProjectsClient } from '@876/projects'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { AgentRouteHealth } from '@876/projects/route-health'
import { usageReadingAge } from '@876/projects/usage-ledger'

import type { HostEnvironment } from '../env.js'
import { resolveProfileAccount } from './accounts.js'
import { createBucketMap, readBucketOverrides, type BucketMap } from './buckets.js'
import { isRouteSuspended, type LaunchProfileEntry } from './profiles.js'
import { bucketStatus, normalizeLedgerRow, UsageLedger } from './usage-ledger.js'
import type { HarnessId } from '../harness.js'
import { readMachineCredential } from './machine-monitor.js'
import { readHarnessUsage, spawnRunner, type RunCommand } from './usage-collector.js'
import type { T3UsageWindowSource } from './usage-readers.js'

/** Built-in login status command for a harness when a profile sets no `authCheck`. */
export function getHarnessAuthCheckCommand(harness: string): string[] | null {
  const bin = (HARNESS_LAUNCH_PROFILES as Record<string, { binaries: string[] }>)[harness]
    ?.binaries[0] ?? harness
  switch (harness) {
    case 'codex': return [bin, 'login', 'status']
    case 'claude': return [bin, 'auth', 'status']
    case 'agy': return [bin, 'models']
    case 'opencode': return [bin, 'auth', 'list']
    case 'command-code': return [bin, 'status']
    default: return null
  }
}

export type UsageCandidate = {
  name: string
  profile: LaunchProfileEntry
  accountRef?: string
}

export const usageAccountLabel = (profile: LaunchProfileEntry): string =>
  profile.account ?? profile.harness

export type UsageReaderDeps = {
  host: HostEnvironment
  ledger: UsageLedger
  run: RunCommand
  buckets?: BucketMap
  machineId?: string
  t3Source?: T3UsageWindowSource
  fetch?: typeof fetch
  reader?: typeof readHarnessUsage
  /** The models the account itself offers, so a quota family it cannot use is not shown as available. */
  accountModels?: (subject: { harness: string; env: Record<string, string> }, signal?: AbortSignal) => Promise<string[] | null>
  /**
   * Asks the server which of these accounts this machine may read now (D02).
   * Returns null when the server cannot be asked; the machine then reads them itself.
   */
  lease?: (accountRefs: string[], signal?: AbortSignal) => Promise<Set<string> | null>
}

export type UsageStepDeps = UsageReaderDeps & {
  suspendedRoutes?: AgentRouteHealth[]
  now: number
}

/** Rank permitted launch routes using observations already in the ledger. */
export async function runUsageStep(
  input: { candidates: readonly UsageCandidate[] },
  deps: UsageStepDeps
): Promise<{ chosen: UsageCandidate; chose: string | null; warning: string | null }> {
  const buckets = deps.buckets ?? createBucketMap()
  const [rows, localRoutes] = await Promise.all([
    deps.ledger.read().catch(() => []),
    deps.ledger.routes().catch(() => []),
  ])
  const latestRoutes = new Map<string, AgentRouteHealth>()
  for (const route of [...deps.suspendedRoutes ?? [], ...localRoutes]) {
    const previous = latestRoutes.get(route.scopeKey)
    if (!previous || route.observedAt >= previous.observedAt) latestRoutes.set(route.scopeKey, route)
  }
  const quotaRoutes = [...latestRoutes.values()]
    .filter((route) => route.reason === 'quota')
    .sort((a, b) => b.observedAt - a.observedAt)
  const ranked = await Promise.all(input.candidates.map(async (candidate) => {
    const { profile } = candidate
    const accountRef = candidate.accountRef ?? (await resolveProfileAccount(deps.host, profile)).accountRef
    const bucket = buckets.bucketOf(profile.harness, profile.model)
    const status = bucketStatus(rows, { harnessKey: profile.harness, accountRef, bucket, model: profile.model }, deps.now)
    const route = isRouteSuspended(profile.harness, accountRef, profile.model, quotaRoutes, deps.now, buckets).record
    const routeExhausted = route &&
      (status.observedAt === null || route.observedAt >= status.observedAt)
    const exhaustedAt = routeExhausted
      ? route.observedAt
      : status.state === 'exhausted' ? status.observedAt : null
    return { candidate: { ...candidate, accountRef }, bucket, exhaustedAt,
      rank: exhaustedAt !== null ? 2 : status.state === 'available' ? 0 : 1 }
  }))
  const ordered = [...ranked].sort((a, b) => a.rank - b.rank)
  const { candidate: chosen, bucket, exhaustedAt } = ordered[0]!
  const account = (await resolveProfileAccount(deps.host, chosen.profile)).label ?? usageAccountLabel(chosen.profile)
  const date = exhaustedAt === null ? null : new Date(exhaustedAt * 1000).toISOString()
  const stale = exhaustedAt !== null && usageReadingAge(exhaustedAt, deps.now).stale
  return {
    chosen,
    chose: chosen.name === ranked[0]?.candidate.name ? null : `chose ${account} (recent quota reading)`,
    warning: date === null ? null : `${account} (${bucket}) was recorded exhausted at ${date}${stale ? ' (stale)' : ''}, launching anyway`,
  }
}

/** One cache and outbox per home; shared API reads have a 30-second TTL. */
export function createUsageDependencies(input: {
  host: HostEnvironment
  machineId: string
  projects?: ProjectsClient
  organizationId?: string
  run?: RunCommand
  t3Source?: T3UsageWindowSource
  fetch?: typeof fetch
}): Omit<UsageStepDeps, 'now' | 'suspendedRoutes'> {
  const { projects, organizationId, host } = input
  const run = input.run ?? spawnRunner(host)
  const ledger = new UsageLedger({
    homeDir: host.homeDir,
    readRemote:
      projects && organizationId
        ? async () => {
            const result = await projects.delivery.fleet.retrieve(
              organizationId,
              { signal: AbortSignal.timeout(3000) }
            )
            if (!result.data) return null
            return [
              ...(result.data.accounts ?? []).flatMap((account) => account.windows),
              ...result.data.clearedWindows ?? [],
            ].map(({ resetsIn: _resetsIn, observedOnMachineId: _machineId, ...window }) =>
              normalizeLedgerRow(window)
            )
          }
        : undefined,
    writeRemote:
      projects && organizationId
        ? async (rows) => {
            for (let i = 0; i < rows.length; i += 50) {
              const result = await projects.delivery.usage.recordLimits(
                organizationId,
                {
                  snapshots: rows
                    .slice(i, i + 50)
                    .map((row) => ({
                      ...row,
                      observedOnMachineId: input.machineId,
                    })),
                },
                { signal: AbortSignal.timeout(5000) }
              )
              if (result.error) return false
            }
            return true
          }
        : undefined,
    writeRouteRemote:
      projects && organizationId
        ? async (route) => {
            const result = await projects.delivery.routeHealth.upsert(
              organizationId,
              {
                harnessKey: route.harnessKey,
                accountRef: route.accountRef,
                model: route.model,
                bucket: route.bucket,
                status: route.status,
                reason: route.reason,
                resetAt: route.resetAt,
                detail: route.detail,
                observedAt: route.observedAt,
                observedByExecutionId:
                  route.observedByExecutionId ?? undefined,
              },
              { signal: AbortSignal.timeout(5000) }
            )
            return !result.error
          }
        : undefined,
  })
  const lease: UsageReaderDeps['lease'] =
    projects && organizationId
      ? async (accountRefs, signal) => {
          const credential = await readMachineCredential(host.homeDir)
          if (!credential || credential.machineId !== input.machineId) return null
          const result = await projects.delivery.machines.collectionLease(
            organizationId,
            input.machineId,
            credential.credential,
            { accountRefs },
            { signal: signal ?? AbortSignal.timeout(5000) }
          )
          return result.data ? new Set(result.data.granted) : null
        }
      : undefined
  const accountModels: UsageReaderDeps['accountModels'] = async (subject, signal) => {
    // Loaded here because preflight imports this module.
    const { getHarnessModelListingProbe, parseModelsOutput } = await import('./preflight.js')
    const probe = getHarnessModelListingProbe(subject.harness as HarnessId)
    if (!probe) return null
    const result = await run(probe.command, { env: subject.env, timeoutMs: 10_000, signal })
    if (result.timedOut || result.exitCode !== 0) return null
    const models = parseModelsOutput(result.stdout, probe.parser)
    return models.length ? models : null
  }
  return {
    host, run, ledger, lease, accountModels,
    buckets: createBucketMap(readBucketOverrides(host.homeDir)),
    machineId: input.machineId,
    t3Source: input.t3Source,
    fetch: input.fetch,
  }
}
