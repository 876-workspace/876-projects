import { buildRouteHealthScopeKey } from '@876/projects/route-health'
import { hostEnvironmentFromProcess } from '../env.js'
import { launchHarnessId } from '../harness.js'
import { resolveDelegationApi } from './delegations.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { createUsageDependencies } from './usage-preflight.js'

/** Learn route exhaustion from a Rex terminal refusal using the execution's account binding. */
export async function learnRexQuotaFailure(
  executionId: string,
  machineId: string,
  exit: { exit_code: number; error?: string },
  observedAt: number
) {
  if (
    !exit.error ||
    exit.exit_code === 0 ||
    !/quota|limit|429|RESOURCE_EXHAUSTED/i.test(exit.error)
  )
    return
  const host = hostEnvironmentFromProcess()
  const api = await resolveDelegationApi(host.homeDir)
  if (!api) throw new Error('No Projects credentials for quota evidence')
  const result = await api.projects.delivery.fleet.retrieve(
    api.organizationId,
    { signal: AbortSignal.timeout(3000) }
  )
  const agent = result.data?.machines
    .find((machine) => machine.id === machineId)
    ?.agents.find((agent) => agent.executionId === executionId)
  if (!agent?.accountRef || !agent.harness)
    throw new Error('No account binding for quota evidence')
  const harness = launchHarnessId(agent.harness) ?? agent.harness
  const parsed = parseHarnessEnd({
    exitCode: exit.exit_code,
    signal: null,
    tail: exit.error,
    now: observedAt,
    launch: {
      harness,
      account: agent.accountLabel ?? agent.accountRef,
      model: agent.model ?? '',
    },
  })
  if (parsed.class !== 'quota') return
  const { ledger, buckets } = createUsageDependencies({
    host,
    machineId,
    projects: api.projects,
    organizationId: api.organizationId,
  })
  const scope = {
    harnessKey: harness,
    accountRef: agent.accountRef,
    model: null,
    bucket: parsed.bucket ?? null,
  }
  const scopeKey = buildRouteHealthScopeKey(scope)
  const resetAt = parsed.resetsAt ?? null
  await ledger.recordRoute({
    ...scope,
    id: `local:${scopeKey}`,
    scopeKey,
    status: 'suspended',
    reason: 'quota',
    resetAt,
    detail: parsed.evidence,
    observedByExecutionId: executionId,
    observedAt,
    createdAt: observedAt,
    updatedAt: observedAt,
  })
  if (parsed.bucket)
    await ledger.record([
      {
        harnessKey: harness,
        accountRef: agent.accountRef,
        bucket: parsed.bucket,
        windowKind: parsed.windowKind ?? 'unknown',
        windowMinutes: parsed.windowInferred
          ? null
          : (buckets
              ?.windowsOf(harness, parsed.bucket)
              .find((window) => window.kind === parsed.windowKind)?.minutes ??
            null),
        scopeModel: null,
        state: 'exhausted',
        provenance: 'error',
        usedPercent: null,
        resetsAt: resetAt,
        observedAt,
      },
    ])
}
