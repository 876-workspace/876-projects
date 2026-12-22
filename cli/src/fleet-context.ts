import {
  formatResetDuration,
  usageReadingAge,
  usageLimitStatus,
  USAGE_COLLECTION_INTERVAL_SECONDS,
  usageWindowStatus,
  mergeFleetAccounts,
  sameAccountRef,
  type FleetStatus,
  type AgentRouteHealth,
} from '@876/projects'
import { readFleetStatus, type FleetReaderApi } from './daemon/fleet-read.js'

/** Latest route evidence, with unknown-reset refusals expiring on the reading cadence. */
export function activeQuotaRefusals(
  routes: readonly AgentRouteHealth[],
  accountRef: string | readonly string[],
  now: number
) {
  const refs = typeof accountRef === 'string' ? [accountRef] : accountRef
  const latest = new Map<string, AgentRouteHealth>()
  for (const route of routes) {
    const previous = latest.get(route.scopeKey)
    if (!previous || route.observedAt >= previous.observedAt)
      latest.set(route.scopeKey, route)
  }
  return [...latest.values()].filter(
    (route) =>
      route.reason === 'quota' &&
      route.status === 'suspended' &&
      refs.some((ref) => sameAccountRef(route.accountRef, ref)) &&
      (route.resetAt === null
        ? !usageReadingAge(route.observedAt, now).stale
        : route.resetAt > now)
  )
}

/** A current, advisory view of fleet capacity. All times are Unix seconds. */
export function buildFleetContext(
  fleet: FleetStatus | null = null,
  now = Math.floor(Date.now() / 1000)
) {
  return {
    generatedAt: new Date(now * 1000).toISOString(),
    error: fleet ? null : 'Fleet could not be read',
    accounts: mergeFleetAccounts(fleet?.accounts ?? [], now).map((account) => {
      const refusals = activeQuotaRefusals(
        fleet?.suspendedRoutes ?? [],
        [account.accountRef, ...(account.aliasRefs ?? [])],
        now
      )
      const windows = account.windows
        .filter((row) => !row.cleared && row.windowKind !== 'successful_turn')
        .map((row) => {
          const { status, reason } = usageWindowStatus(row, now)
          const resetPassed = row.resetsAt !== null && row.resetsAt <= now
          const { ageSeconds } = usageReadingAge(row.observedAt, now)
          const stale = ageSeconds > USAGE_COLLECTION_INTERVAL_SECONDS
          const failure = refusals.find(
            (route) =>
              route.harnessKey === row.harnessKey &&
              (!route.bucket || route.bucket === row.bucket)
          )
          const exhausted =
            Boolean(failure) ||
            usageLimitStatus(row, now).status === 'limit-reached'
          const unavailable =
            resetPassed ||
            status !== 'fresh' ||
            stale ||
            account.stale ||
            account.status === 'disabled' ||
            account.readiness?.state === 'signed-out'
          const state = exhausted
            ? 'exhausted'
            : unavailable
              ? 'unknown'
              : row.state
          return {
            // The number a failed read could not renew, to be shown as old.
            ...(status === 'unreadable' && !resetPassed
              ? { lastReading: { usedPercent: row.usedPercent } }
              : {}),
            harness: row.harnessKey,
            bucket: row.bucket,
            window: row.windowKind,
            model: row.scopeModel,
            usedPercent:
              state === 'exhausted'
                ? 100
                : state === 'available'
                  ? row.usedPercent
                  : null,
            state,
            ageSeconds,
            resetsAt: failure?.resetAt ?? row.resetsAt,
            collectorHealth:
              status === 'unreadable'
                ? 'failing'
                : stale || status === 'stale'
                  ? 'unknown'
                  : 'healthy',
            error:
              reason ??
              failure?.detail ??
              (stale || status === 'stale' || account.stale
                ? 'stale reading'
                : resetPassed
                  ? 'reset needs verification'
                  : null),
            errorAt: reason ? row.unreadableAt ?? row.observedAt : null,
          }
        })
      const newest = account.windows.reduce<number | null>(
        (latest, row) =>
          row.cleared
            ? latest
            : Math.max(latest ?? row.observedAt, row.observedAt),
        null
      )
      return {
        account: account.label,
        accountRef: account.accountRef,
        machines: account.machines,
        harness:
          account.installs?.[0]?.harnessKey ??
          account.windows[0]?.harnessKey ??
          account.providerKey,
        state:
          refusals.length ||
          windows.some((window) => window.state === 'exhausted')
            ? 'exhausted'
            : windows.length &&
                windows.every((window) => window.state === 'available')
              ? 'available'
              : 'unknown',
        ageSeconds:
          newest === null ? null : usageReadingAge(newest, now).ageSeconds,
        collectorHealth: windows.some(
          (window) => window.collectorHealth === 'failing'
        )
          ? 'failing'
          : windows.length &&
              windows.every((window) => window.collectorHealth === 'healthy')
            ? 'healthy'
            : 'unknown',
        error:
          windows.find((window) => window.error)?.error ??
          refusals[0]?.detail ??
          account.readiness?.detail ??
          (windows.length ? null : 'no reading'),
        windows,
        failures: refusals.map((route) => ({
          bucket: route.bucket,
          harness: route.harnessKey,
          resetsAt: route.resetAt,
          error: route.detail,
          observedAt: route.observedAt,
        })),
      }
    }),
    machines: (fleet?.machines ?? []).map((machine) => ({
      id: machine.id,
      label: machine.label,
      online: machine.online,
      draining: machine.draining,
      ageSeconds:
        machine.sampledAt == null
          ? null
          : usageReadingAge(machine.sampledAt, now).ageSeconds,
      stale:
        machine.sampledAt == null ||
        usageReadingAge(machine.sampledAt, now).ageSeconds >
          USAGE_COLLECTION_INTERVAL_SECONDS,
      availableMemoryBytes: machine.online
        ? (machine.snapshot?.availableMemoryBytes ?? null)
        : null,
      runningWorkers: machine.online
        ? (machine.snapshot?.workerHeadroom?.workers ??
          machine.agents.filter((agent) =>
            ['starting', 'connected', 'active', 'running'].includes(agent.state)
          ).length)
        : null,
      runtimeHealth: machine.online ? (machine.facts?.runtimes ?? []) : [],
    })),
  }
}

export type FleetContext = ReturnType<typeof buildFleetContext>

export async function readFleetContext(
  api: FleetReaderApi | null,
  now?: number
): Promise<FleetContext> {
  const result = api ? await readFleetStatus(api) : null
  const context = buildFleetContext(result?.ok ? result.fleet : null, now)
  return result && !result.ok ? { ...context, error: result.reason } : context
}

function formatFleetWindow(window: FleetContext['accounts'][number]['windows'][number]): string {
  const name = `  ${window.bucket}/${window.window}${window.model ? ` (${window.model})` : ''}`
  const error = window.error
    ? `${window.error}${window.errorAt === null ? '' : ` (${new Date(window.errorAt * 1000).toISOString()})`}`
    : null
  const resets = window.resetsAt === null ? '' : `, resets ${new Date(window.resetsAt * 1000).toISOString()}`
  if (window.lastReading) {
    const used = window.lastReading.usedPercent
    return `${name}: error ${error}; old reading ${used === null ? 'without a percentage' : `${used}% used`}, ${formatResetDuration(window.ageSeconds)} old${window.state === 'exhausted' ? ', spent until its reset' : ''}${resets}`
  }
  return `${name}: ${window.state}${window.usedPercent === null ? '' : `, ${window.usedPercent}% used`}, read ${window.ageSeconds}s ago${error ? `, ${error}` : ''}${resets}`
}

export function formatFleetContext(context: FleetContext): string {
  return [
    `Fleet context (${context.generatedAt})`,
    ...(context.error ? [context.error] : []),
    ...context.accounts.flatMap((account) => [
      `${account.account} (${account.harness}): ${account.state}, collector ${account.collectorHealth}${account.error ? `, ${account.error}` : ''}`,
      ...account.windows.map(formatFleetWindow),
      ...account.failures.map(
        (failure) =>
          `  Quota refusal ${failure.bucket ?? failure.harness}: ${failure.error ?? 'quota exhausted'}${failure.resetsAt === null ? '' : `, resets ${new Date(failure.resetsAt * 1000).toISOString()}`}`
      ),
    ]),
    ...context.machines.map(
      (machine) =>
        `${machine.label}: ${machine.online ? 'online' : 'offline'}${machine.draining ? ', draining' : ''}, memory ${machine.availableMemoryBytes === null ? 'unknown' : `${(machine.availableMemoryBytes / 1024 ** 3).toFixed(1)} GiB available`}${machine.ageSeconds === null ? ', sample age unknown' : `, sample ${machine.ageSeconds}s ago${machine.stale ? ' (stale)' : ''}`}, workers ${machine.runningWorkers ?? 'unknown'}, runtimes ${machine.runtimeHealth.map((runtime) => `${runtime.kind} ${runtime.healthy ? 'healthy' : 'unhealthy'}`).join(', ') || 'unknown'}`
    ),
  ].join('\n')
}
