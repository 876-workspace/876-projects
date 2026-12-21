import { machineId } from './machine.js'
import { authRefusalDetail } from './account-refusal.js'
import type { InstallRoute } from './launch-target.js'
import { resolveDelegationApi } from './delegations.js'
import {
  readInstallRoutes,
  resolveAccountTargetRef,
  resolveRouteAccount,
} from './accounts.js'
import { normalizeLedgerRow } from './usage-ledger.js'
import { createUsageDependencies, type UsageStepDeps } from './usage-preflight.js'
import { runPreflight, type RunPreflightOptions } from './preflight.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { buildRouteHealthScopeKey } from '@876/projects/route-health'
import { usageReadingAge } from '@876/projects/usage-ledger'
import { quotaCheckIn, type FleetStatus } from '@876/projects'
import { buildFleetContext, formatFleetContext, type FleetContext } from '../fleet-context.js'
import { createBucketMap } from './buckets.js'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { collectUsageSnapshot, formatUsageSnapshot } from './usage-snapshot.js'

export const USAGE_HELP = 'Usage: eight76 usage [snapshot [--local|--refresh] [--json]] | check|classify|show --harness <h> --account <a> --model <m> [--exit-code <n>] [--signal <s>] [--observed-at <epoch-seconds>]'

/** The same preflight used by managed launches, or a classifier for an exit tail on stdin. */
export async function commandUsage(
  host: HostEnvironment,
  out: { log(message: string): void },
  argv: string[],
  deps: { readFleet?: () => Promise<FleetStatus | null>; usage?: Omit<UsageStepDeps, 'now'>; stdin?: () => Promise<string>; now?: number; route?: InstallRoute; probes?: RunPreflightOptions['probes'] } = {}
): Promise<number> {
  const [command = 'snapshot', ...flags] = argv
  if (command === 'snapshot') {
    if (flags.some((flag) => !['--json', '--local', '--refresh'].includes(flag))) {
      out.log(USAGE_HELP)
      return 2
    }
    const json = flags.includes('--json')
    const refresh = flags.includes('--refresh')
    const local = flags.includes('--local')
    const api = (refresh && !deps.usage) || (!local && !deps.readFleet)
      ? await resolveDelegationApi(host.homeDir)
      : null
    const remote = refresh || !local
      ? await (deps.readFleet
          ? deps.readFleet()
          : api
            ? api.projects.delivery.fleet
                .retrieve(api.organizationId, { signal: AbortSignal.timeout(5000) })
                .then((result) => result.data ?? null)
            : Promise.resolve(null)
        ).catch(() => null)
      : null
    if (!refresh && !local && remote) {
      const fleetContext = buildFleetContext(remote, deps.now)
      out.log(json ? JSON.stringify({ ...quotaCheckIn(remote.accounts ?? [], deps.now, remote.suspendedRoutes ?? []), fleetContext }, null, 2) : formatFleetContext(fleetContext))
      return 0
    }
    if (!refresh && !local && !remote)
      out.log('The server is unreachable; reading this machine only.')

    const usage = deps.usage ?? createUsageDependencies({
      host,
      machineId: refresh ? await machineId(host.homeDir) : 'local',
      projects: refresh ? api?.projects : undefined,
      organizationId: refresh ? api?.organizationId : undefined,
    })
    const { snapshot } = await collectUsageSnapshot(usage, {
      now: deps.now === undefined ? undefined : () => deps.now!,
      record: refresh,
      serverRoutes: refresh ? remote?.suspendedRoutes : undefined,
    })
    if (refresh && !remote && !json)
      out.log('The server is unreachable; this refresh can only confirm local readings.')
    const fleetContext: FleetContext = {
      ...buildFleetContext(remote, deps.now),
      generatedAt: snapshot.generatedAt,
      accounts: snapshot.accounts.map((account) => ({
        account: account.account, accountRef: account.accountRef, harness: account.harness,
        machines: remote?.accounts?.find((entry) => entry.accountRef === account.accountRef)?.machines ?? [],
        state: account.quota, ageSeconds: account.ageSeconds, collectorHealth: account.collectorHealth,
        error: account.lastError?.message ?? account.lastError?.reason ?? account.refusal ?? (account.freshness !== 'fresh' ? 'stale reading' : null),
        windows: account.windows.map((window) => ({
          harness: window.harnessKey, bucket: window.bucket, window: window.windowKind, model: window.scopeModel,
          state: window.quota, usedPercent: window.quota === 'unknown' ? null : window.usedPercent,
          ageSeconds: window.ageSeconds, resetsAt: window.resetsAt,
          collectorHealth: account.collectorHealth, error: window.reason ?? account.lastError?.message ?? account.lastError?.reason ?? (window.freshness !== 'fresh' ? 'stale reading' : null),
          errorAt: window.reason ? window.unreadableAt ?? window.observedAt : account.lastError?.at ?? null,
        })),
        failures: account.quotaRefusals,
      })),
    }
    out.log(json ? JSON.stringify({ ...snapshot, fleetContext }, null, 2) : `${formatUsageSnapshot(snapshot)}\n${formatFleetContext(fleetContext)}`)
    return 0
  }
  const values: Record<string, string> = {}
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i]!
    const value = flags[i + 1]
    if (!['--harness', '--account', '--model', '--exit-code', '--signal', '--observed-at'].includes(flag) || !value || value.startsWith('--')) {
      out.log(USAGE_HELP)
      return 2
    }
    values[flag] = value
  }
  const harness = values['--harness']
  const account = values['--account']
  const model = values['--model']
  if (values['--observed-at'] && (command !== 'classify' || !/^\d+$/.test(values['--observed-at']))) {
    out.log(USAGE_HELP)
    return 2
  }
  const now = deps.now ?? (values['--observed-at'] ? Number(values['--observed-at']) : Math.floor(Date.now() / 1000))
  if (command === 'classify') {
    if (!harness || !account || !model || (values['--exit-code'] && !/^-?\d+$/.test(values['--exit-code']))) {
      out.log(USAGE_HELP)
      return 2
    }
    const tail = await (deps.stdin ?? (async () => {
      let tail = ''
      for await (const chunk of process.stdin) tail = (tail + chunk.toString()).slice(-16_000)
      return tail
    }))()
    const parsed = parseHarnessEnd({
      exitCode: Number(values['--exit-code'] ?? 1), signal: values['--signal'] ?? null,
      tail, launch: { harness, account, model }, now,
    })
    if (parsed.class === 'quota' || parsed.class === 'auth') {
      const routes = await readInstallRoutes(host.homeDir).catch(() => ({}))
      const matching = Object.entries(routes).find(([name, p]) => p.harness === harness && (p.account === account || name === account))
      const resolved =
        deps.route || matching?.[1]
          ? await resolveRouteAccount(host, { ...(deps.route ?? matching?.[1]), harness: harness as HarnessId, account, model })
          : { ...(await resolveAccountTargetRef(host.homeDir, account)), confidence: 'high' as const }
      const resolvedAccountRef = resolved.accountRef
      const api = deps.usage ? null : await resolveDelegationApi(host.homeDir)
      const usage = deps.usage ?? createUsageDependencies({ host, machineId: await machineId(host.homeDir),
        projects: api?.projects, organizationId: api?.organizationId })
      if (parsed.class === 'quota') await usage.ledger.record([normalizeLedgerRow({
        harnessKey: harness, accountRef: resolvedAccountRef, bucket: parsed.bucket!, windowKind: parsed.windowKind ?? 'unknown',
        windowMinutes: parsed.windowInferred ? null : (usage.buckets ?? createBucketMap()).windowsOf(harness, parsed.bucket!).find((window) => window.kind === parsed.windowKind)?.minutes ?? null,
        scope: 'account', rawId: null, scopeModel: null, unit: null, used: null, limit: null,
        state: 'exhausted', provenance: 'error', confidence: resolved.confidence, usedPercent: null,
        resetsAt: parsed.resetsAt ?? null, observedAt: now,
      })])
      else {
        const scopeKey = buildRouteHealthScopeKey({ harnessKey: harness, accountRef: resolvedAccountRef, model: null })
        await usage.ledger.recordRoute({ id: `local:${scopeKey}`, scopeKey, harnessKey: harness, accountRef: resolvedAccountRef,
          model: null, bucket: null, status: 'suspended', reason: 'auth', resetAt: null,
          detail: await authRefusalDetail(harness, parsed.evidence, host.homeDir), observedAt: now, observedByExecutionId: null, createdAt: now, updatedAt: now })
      }
    }
    out.log(JSON.stringify(parsed))
    return 0
  }
  if (command !== 'check' && command !== 'show') {
    out.log(USAGE_HELP)
    return 2
  }
  const api = deps.usage ? null : await resolveDelegationApi(host.homeDir)
  const usage = deps.usage ?? createUsageDependencies({
    host, machineId: await machineId(host.homeDir),
    projects: api?.projects, organizationId: api?.organizationId,
  })
  if (command === 'show') {
    out.log(JSON.stringify((await usage.ledger.read()).filter((row) => !row.cleared).map((row) => ({
      ...row, ...usageReadingAge(row.observedAt, now),
    })), null, 2))
    return 0
  }
  if (!harness || !account || !model) { out.log(USAGE_HELP); return 2 }
  const routes = await readInstallRoutes(host.homeDir)
  const matching = Object.entries(routes).find(([name, p]) => p.harness === harness && (p.account === account || name === account))
  if (!deps.route && !matching && account !== harness) {
    out.log(`No install maps account ${account} to ${harness} on this machine. Detect installs with eight76 accounts detect.`)
    return 2
  }
  const route: InstallRoute = { ...(deps.route ?? matching?.[1]), harness: harness as HarnessId, account, model }
  const name = matching?.[0] ?? account
  await collectUsageSnapshot(usage, {
    now: () => now, routes: { [name]: route }, record: true, reuseFresh: true,
  })
  const fleet = api ? await api.projects.delivery.fleet.retrieve(api.organizationId) : null
  const result = await runPreflight({
    route, routeName: matching?.[0] ?? account, env: host, usageOnly: true,
    probes: deps.probes,
    usage: { candidates: [{ name, route }],
      deps: { ...usage, now, suspendedRoutes: fleet?.data?.suspendedRoutes } },
  })
  out.log(result.ok ? `876-quota: go account=${account}${result.warning ? ` (${result.warning})` : ''}` : result.message ?? 'Preflight failed.')
  return result.ok ? 0 : 1
}
