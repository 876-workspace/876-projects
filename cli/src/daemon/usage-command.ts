import { machineId } from './machine.js'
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
import {
  authRefusalDetail,
  installRefusalRecord,
  installScope,
} from './account-refusal.js'
import { usageReadingAge } from '@876/projects/usage-ledger'
import { quotaCheckIn, type FleetStatus } from '@876/projects'
import { buildFleetContext, formatFleetContext, type FleetContext } from '../fleet-context.js'
import { createBucketMap } from './buckets.js'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { collectUsageSnapshot, formatUsageSnapshot } from './usage-snapshot.js'
import { diagnoseUsageReader } from './usage-debug.js'
import { connectUsageRescan, parseRescanOptions, runUsageRescan } from './usage-rescan.js'

export const USAGE_HELP = 'Usage: eight76 usage [snapshot [--local|--refresh] [--json]] | check --harness <h> --account <a> --verbose | check|classify|show --harness <h> --account <a> --model <m> [--exit-code <n>] [--signal <s>] [--observed-at <epoch-seconds>] | rescan [--since YYYY-MM-DD] [--execution <id>] [--harness <h>] [--apply] [--json]'

/** Shows this machine's failed reads beside the accounts of the merged view. */
function withLocalErrors(
  context: FleetContext,
  snapshot: Awaited<ReturnType<typeof collectUsageSnapshot>>['snapshot'] | null
): FleetContext {
  return {
    ...context,
    accounts: context.accounts.map((account) => {
      const local = snapshot?.accounts.find(
        (entry) => entry.accountRef === account.accountRef
      )
      const failed = local?.lastError
      return failed
        ? {
            ...account,
            collectorHealth: 'failing' as const,
            error: `${failed.reason} on this machine${failed.cause ? ` (${failed.cause})` : ''}${failed.message ? `: ${failed.message}` : ''}`,
          }
        : local?.message
          ? {
              ...account,
              state: 'unknown' as const,
              ageSeconds: null,
              collectorHealth: 'healthy' as const,
              error: local.message,
              windows: [],
            }
          : account
    }),
  }
}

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
    const readFleet = () => (deps.readFleet
      ? deps.readFleet()
      : api
        ? api.projects.delivery.fleet
            .retrieve(api.organizationId, { signal: AbortSignal.timeout(5000) })
            .then((result) => result.data ?? null)
        : Promise.resolve(null)
    ).catch(() => null)
    const remote = refresh || !local ? await readFleet() : null
    if (!refresh && !local && !remote)
      out.log('The server is unreachable; reading this machine only.')
    // Everything but `--local` records what it reads; a plain view reads only what is out of date.
    const record = refresh || !local
    const collect = async () => {
      const usage = deps.usage ?? createUsageDependencies({
        host,
        machineId: record ? await machineId(host.homeDir) : 'local',
        projects: record ? api?.projects : undefined,
        organizationId: record ? api?.organizationId : undefined,
      })
      return (await collectUsageSnapshot(usage, {
        now: deps.now === undefined ? undefined : () => deps.now!,
        record,
        reuseFresh: !refresh && !local,
        onDemand: true,
        serverRoutes: record ? remote?.suspendedRoutes : undefined,
      })).snapshot
    }
    if (!refresh && !local && remote) {
      // A failed local refresh never hides what the server holds.
      let failure: string | null = null
      const snapshot = await collect().catch((error: unknown) => {
        failure = error instanceof Error ? error.message : String(error)
        return null
      })
      // Read again, so the view includes what was just recorded.
      const view = (await readFleet()) ?? remote
      const context = withLocalErrors(buildFleetContext(view, deps.now), snapshot)
      if (failure) context.error = `This machine could not be read: ${failure}`
      out.log(json ? JSON.stringify({ ...quotaCheckIn(view.accounts ?? [], deps.now, view.suspendedRoutes ?? []), fleetContext: context }, null, 2) : formatFleetContext(context))
      return 0
    }

    const snapshot = await collect()
    if (refresh && !remote && !json)
      out.log('The server is unreachable; this refresh can only confirm local readings.')
    const fleetContext: FleetContext = {
      ...buildFleetContext(remote, deps.now),
      generatedAt: snapshot.generatedAt,
      accounts: snapshot.accounts.map((account) => ({
        account: account.account, accountRef: account.accountRef, harness: account.harness,
        machines: remote?.accounts?.find((entry) => entry.accountRef === account.accountRef)?.machines ?? [],
        state: account.quota, ageSeconds: account.ageSeconds, collectorHealth: account.collectorHealth,
        error: account.lastError?.message ?? account.message ?? account.lastError?.reason ?? account.refusal ?? (account.freshness !== 'fresh' ? 'stale reading' : null),
        windows: account.windows.map((window) => ({
          harness: window.harnessKey, bucket: window.bucket, window: window.windowKind, model: window.scopeModel,
          state: window.quota, usedPercent: window.quota === 'unknown' ? null : window.usedPercent,
          ageSeconds: window.ageSeconds, resetsAt: window.resetsAt,
          collectorHealth: account.collectorHealth, error: window.reason ?? account.lastError?.message ?? account.lastError?.reason ?? (window.freshness !== 'fresh' ? 'stale reading' : null),
          ...(window.status === 'unreadable' && window.state !== 'needs-verification'
            ? { lastReading: { usedPercent: window.usedPercent } }
            : {}),
          errorAt: window.reason ? window.unreadableAt ?? window.observedAt : account.lastError?.at ?? null,
        })),
        failures: account.quotaRefusals,
      })),
    }
    out.log(json ? JSON.stringify({ ...snapshot, fleetContext }, null, 2) : `${formatUsageSnapshot(snapshot)}\n${formatFleetContext(fleetContext)}`)
    return 0
  }
  if (command === 'rescan') {
    const options = parseRescanOptions(flags, deps.now)
    if (!options) {
      out.log(USAGE_HELP)
      return 2
    }
    const connected = await connectUsageRescan(host.homeDir)
    if (!connected) {
      out.log('This machine is not enrolled with the server. Run eight76 daemon status.')
      return 1
    }
    return runUsageRescan(connected, out, options)
  }
  const verbose = command === 'check' && flags.includes('--verbose')
  const pairs = verbose ? flags.filter((flag) => flag !== '--verbose') : flags
  const values: Record<string, string> = {}
  for (let i = 0; i < pairs.length; i += 2) {
    const flag = pairs[i]!
    const value = pairs[i + 1]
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
        // The refusal belongs to this install, so other installs of the account keep launching.
        const install = installScope(await machineId(host.homeDir), harness, (deps.route ?? matching?.[1])?.env, host.homeDir)
        await usage.ledger.recordRoute(installRefusalRecord({ harness, accountRef: resolvedAccountRef, install,
          detail: await authRefusalDetail(harness, parsed.evidence, host.homeDir), observedAt: now, observedByExecutionId: null }))
      }
    }
    out.log(JSON.stringify(parsed))
    return 0
  }
  if (command !== 'check' && command !== 'show') {
    out.log(USAGE_HELP)
    return 2
  }
  const api = deps.usage || verbose ? null : await resolveDelegationApi(host.homeDir)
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
  if (!harness || !account || (!model && !verbose)) { out.log(USAGE_HELP); return 2 }
  const routes = await readInstallRoutes(host.homeDir)
  const matching = Object.entries(routes).find(([name, p]) => p.harness === harness && (p.account === account || name === account))
  if (!deps.route && !matching && account !== harness) {
    out.log(`No install maps account ${account} to ${harness} on this machine. Detect installs with eight76 accounts detect.`)
    return 2
  }
  const route: InstallRoute = { ...(deps.route ?? matching?.[1]), harness: harness as HarnessId, account, model: model ?? '' }
  const name = matching?.[0] ?? account
  if (verbose)
    return diagnoseUsageReader({ host, out, run: usage.run, name, route, now })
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
