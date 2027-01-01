import { delegationRoleSchema } from '@876/projects'
import {
  buildRouteHealthScopeKey,
  sanitizeRouteHealthDetail,
  type AgentRouteHealth,
} from '@876/projects/route-health'
import type { CreateExecutionReportInput } from '@876/projects'

import {
  authRefusalDetail,
  clearAccountRefusal,
  installRefusalRecord,
  installScope,
} from '../account-refusal.js'
import { resolveRouteAccount } from '../accounts.js'
import { createBucketMap, readBucketOverrides } from '../buckets.js'
import { classifyExit, type ExitClassification } from '../classify.js'
import {
  fetchDelegationPreferences,
  type DelegationApi,
  startDelegation,
  type DelegationContext,
  type StartDelegationOptions,
} from '../delegations.js'
import type { Engine } from '../engine.js'
import type { InstallRoute } from '../launch-target.js'
import { parseQuotaReset } from '../quota.js'
import { parseHarnessEnd } from '../quota-parsers.js'
import { buildRecoveryReport, lastToolMessage } from '../recovery-report.js'
import type { LeftReport } from '../report-fallback.js'
import { isRouteSuspended } from '../route-suspension.js'
import type { ObserverTokens } from '../taps/observer-tokens.js'
import type { UsageCandidate, UsageStepDeps } from '../usage-preflight.js'
import type { RexTerminal } from '../../runtimes/rex-forwarder.js'

const nowSeconds = () => Math.floor(Date.now() / 1000)

/** Marks the single automatic retry so it never falls back again. */
const FALLBACK_NOTE_PREFIX = 'fallback after'

export type ActiveDelegation = {
  routeName: string
  route: InstallRoute
  cwd: string
  hasExplicitTarget: boolean
  tokenId: string
  observerId: string | null
  observerCredentialId: string | null
  /** The credential in the worker's own environment. */
  telemetryCredentialId: string | null
  stopRefresh: () => Promise<void>
  usage: UsageStepDeps
  options: StartDelegationOptions
  candidates: UsageCandidate[]
  routeRecording?: Promise<AgentRouteHealth>
  metadataRecorded: boolean
}

/** Delegations launched by each daemon engine, keyed by Execution id. */
const activeByEngine = new WeakMap<Engine, Map<string, ActiveDelegation>>()

export function activeDelegations(
  engine: Engine
): Map<string, ActiveDelegation> {
  let map = activeByEngine.get(engine)
  if (!map) {
    map = new Map()
    activeByEngine.set(engine, map)
  }
  return map
}

/** Used by a forwarder created before the daemon's Engine exists. */
export function activeDelegationsOf(
  engine: () => Engine | undefined
): ReadonlyMap<string, ActiveDelegation> {
  const current = () => {
    const value = engine()
    return value
      ? activeDelegations(value)
      : new Map<string, ActiveDelegation>()
  }
  return {
    get: (executionId) => current().get(executionId),
    has: (executionId) => current().has(executionId),
    entries: () => current().entries(),
    keys: () => current().keys(),
    values: () => current().values(),
    forEach: (callback, thisArg) => current().forEach(callback, thisArg),
    get size() {
      return current().size
    },
    [Symbol.iterator]: () => current()[Symbol.iterator](),
  }
}

export function matchesAttempt(
  candidate: UsageCandidate,
  routes: AgentRouteHealth[],
  usage: UsageStepDeps
): boolean {
  const { harness, model } = candidate.route
  return isRouteSuspended(
    harness,
    candidate.accountRef,
    model,
    routes.map((route) => ({ ...route, observedAt: usage.now, resetAt: null })),
    usage.now,
    usage.buckets,
    installScope(
      usage.machineId,
      harness,
      candidate.route.env,
      usage.host.homeDir
    )
  ).suspended
}

/** Stops token renewal and revokes the credentials issued for a launch. */
export async function settleDelegation(
  engine: Engine,
  api: DelegationApi,
  executionId: string,
  observerTokens?: ObserverTokens
): Promise<ActiveDelegation | undefined> {
  const active = activeDelegations(engine)
  const delegation = active.get(executionId)
  if (!delegation) return undefined
  active.delete(executionId)
  await delegation.stopRefresh()
  await api.launch.revokeDelegationToken(delegation.tokenId)
  const credentialId =
    delegation.observerCredentialId ??
    (delegation.observerId
      ? observerTokens
        ? (observerTokens.get(delegation.observerId)?.id ?? null)
        : delegation.observerId
      : null)
  if (credentialId) await api.launch.revokeObserverCredential(credentialId)
  if (delegation.telemetryCredentialId)
    await api.launch.revokeObserverCredential(delegation.telemetryCredentialId)
  if (delegation.observerId) observerTokens?.forget(delegation.observerId)
  return delegation
}

export type HandleDelegationExitOptions = DelegationContext & {
  executionId: string
  classification: ExitClassification
  outputTail: string
  /** What its replacement can read. */
  report?: LeftReport
  startup?: boolean
  evidenceOnly?: boolean
}

/** Names a report only when there is one. */
const reportHint = (report: LeftReport | undefined, executionId: string) =>
  report === 'recovery'
    ? `read the recovery report for ${executionId} before resuming.`
    : report === 'worker'
      ? `read the report of ${executionId} before resuming.`
      : `${executionId} left no report, so look at the changes there first.`

/**
 * A managed delegation ended. Usage-limit and auth exits suspend the route;
 * a delegation without an explicit target then gets exactly one automatic
 * fallback attempt on the same Brief. Other failures only release credentials.
 */
export async function handleDelegationExit(
  options: HandleDelegationExitOptions
): Promise<boolean> {
  const { api, executionId, classification } = options
  const delegation = options.evidenceOnly
    ? activeDelegations(options.engine).get(executionId)
    : await settleDelegation(
        options.engine,
        api,
        executionId,
        options.observerTokens
      )
  const { endReason } = classification
  if (
    delegation &&
    !options.evidenceOnly &&
    classification.endClass === 'ok' &&
    !classification.modelError
  ) {
    // A worker that ran to a normal end proves the account works again.
    const worked = await resolveRouteAccount(
      delegation.usage.host,
      delegation.route,
      { env: delegation.options.env }
    )
    await clearAccountRefusal(
      delegation.usage.ledger,
      delegation.route.harness,
      worked.accountRef,
      installScope(
        delegation.usage.machineId,
        delegation.route.harness,
        delegation.route.env,
        delegation.usage.host.homeDir
      ),
      options.now?.() ?? nowSeconds()
    ).catch(() => false)
  }
  if (
    !delegation ||
    classification.modelError ||
    (endReason !== 'usage-limit' && endReason !== 'auth')
  )
    return false

  const reason = endReason === 'usage-limit' ? 'quota' : 'auth'
  const { routeName, route } = delegation
  const observedAt = options.now?.() ?? nowSeconds()
  // Share one in-flight recording promise per delegation so live startup polling
  // and exit finalization never double-upsert the route suspension, and retry
  // waits for the suspension write to land before starting the next attempt.
  if (!delegation.routeRecording) {
    const recording = (async (): Promise<AgentRouteHealth> => {
      const resolvedAccount = await resolveRouteAccount(
        delegation.usage.host,
        route,
        { env: delegation.options.env }
      )
      const accountLabel = resolvedAccount.label
      const accountRef = resolvedAccount.accountRef
      const parsed = parseHarnessEnd({
        exitCode: 1,
        signal: null,
        tail: options.outputTail,
        launch: {
          harness: route.harness,
          account: accountLabel,
          model: route.model,
        },
        now: observedAt,
        buckets: delegation.usage.buckets,
      })
      const bucket =
        parsed.bucket ??
        (
          delegation.usage.buckets ??
          createBucketMap(readBucketOverrides(options.homeDir))
        ).bucketOf(route.harness, route.model)
      const resetAt =
        parsed.resetsAt ??
        classification.quota?.resetAt ??
        parseQuotaReset(options.outputTail, observedAt)
      const evidence = classification.endDetail ?? options.outputTail
      const detail = sanitizeRouteHealthDetail(
        reason === 'auth'
          ? await authRefusalDetail(route.harness, evidence, options.homeDir)
          : evidence
      )
      // A sign-in refusal belongs to this install; a quota refusal to the account's bucket.
      const quotaScopeKey = buildRouteHealthScopeKey({
        harnessKey: route.harness,
        accountRef,
        model: null,
        bucket,
      })
      const record: AgentRouteHealth =
        reason === 'auth'
          ? installRefusalRecord({
              harness: route.harness,
              accountRef,
              install: installScope(
                delegation.usage.machineId,
                route.harness,
                route.env,
                delegation.usage.host.homeDir
              ),
              detail,
              observedAt,
              observedByExecutionId: executionId,
            })
          : {
              id: `local:${quotaScopeKey}`,
              scopeKey: quotaScopeKey,
              harnessKey: route.harness,
              accountRef,
              model: null,
              bucket,
              status: 'suspended',
              reason,
              resetAt,
              detail,
              observedByExecutionId: executionId,
              observedAt,
              createdAt: observedAt,
              updatedAt: observedAt,
            }
      const { scopeKey } = record
      await delegation.usage.ledger.recordRoute(record)
      options.engine.recordRouteEvent({
        scopeKey,
        status: 'suspended',
        reason,
        resetAt: reason === 'auth' ? null : resetAt,
      })
      if (reason === 'quota') {
        await delegation.usage.ledger.record([
          {
            harnessKey: route.harness,
            accountRef,
            bucket,
            windowKind: parsed.windowKind ?? 'unknown',
            windowMinutes: parsed.windowInferred
              ? null
              : (delegation.usage.buckets
                  ?.windowsOf(route.harness, bucket)
                  .find((w) => w.kind === parsed.windowKind)?.minutes ?? null),
            scopeModel: null,
            state: 'exhausted',
            provenance: 'error',
            confidence: resolvedAccount.confidence,
            usedPercent: null,
            resetsAt: resetAt,
            observedAt: options.now?.() ?? nowSeconds(),
          },
        ])
      }
      return record
    })()
    delegation.routeRecording = recording
    recording.catch(() => {
      if (delegation.routeRecording === recording) {
        delegation.routeRecording = undefined
      }
    })
  }
  const routeRecord = await delegation.routeRecording
  if (options.evidenceOnly) return false
  const freshRefusals = [
    ...(delegation.options.freshRefusals ?? []),
    routeRecord,
  ]
  if (
    delegation.hasExplicitTarget ||
    !delegation.candidates.some(
      (candidate) => !matchesAttempt(candidate, freshRefusals, delegation.usage)
    )
  )
    return false

  const failed = await api.projects.delivery.executions.retrieve(
    api.organizationId,
    executionId
  )
  if (failed.error) throw new Error(failed.error.message)
  const { parentExecutionId, briefId, role, continuationNote } = failed.data
  if (
    !parentExecutionId ||
    !briefId ||
    (!options.startup && continuationNote?.startsWith(FALLBACK_NOTE_PREFIX))
  )
    return false
  const preferences = await fetchDelegationPreferences(
    api.projects,
    api.organizationId,
    failed.data.runId,
    undefined,
    // Kept for an offline launch, as on the other paths that read the rules.
    {
      homeDir: options.homeDir,
      ...(options.now ? { now: options.now() * 1000 } : {}),
    }
  )
  // Another launch needs the rules as the first one did.
  if (preferences.error !== null) {
    options.log?.(`no fallback for ${executionId}: ${preferences.error}`)
    return false
  }
  if (preferences.data.rules.autoFallback === 'never') return false

  if (options.startup) {
    // Retry the same Execution: attempts during startup neither notify the
    // parent nor consume the one fallback available after useful work starts.
    await options.engine.prepareRetry(executionId)
    const started = await startDelegation({
      ...delegation.options,
      executionId,
      startupRetry: true,
      freshRefusals,
    })
    return started.ok
  }

  const delegationRole = delegationRoleSchema.safeParse(role)
  const created = await api.projects.delivery.delegations.create(
    api.organizationId,
    {
      parentExecutionId,
      briefId,
      ...(delegationRole.success ? { role: delegationRole.data } : {}),
      continuationNote: `${FALLBACK_NOTE_PREFIX} ${reason} on ${routeName}. Continue in ${delegation.cwd}; ${reportHint(options.report, executionId)}`,
    }
  )
  if (created.error) throw new Error(created.error.message)
  const started = await startDelegation({
    api,
    engine: options.engine,
    homeDir: options.homeDir,
    env: options.env,
    now: options.now,
    log: options.log,
    probes: options.probes,
    usage: options.usage,
    observerTokens: options.observerTokens,
    executionId: created.data.executionId,
    cwd: delegation.cwd,
    reportPath: delegation.options.reportPath,
    grants: delegation.options.grants,
    capabilities: delegation.options.capabilities,
    freshRefusals,
  })
  if (!started.ok)
    options.log?.(
      `fallback ${created.data.executionId} did not start: ${started.error}`
    )
  return false
}

export type HandleRexExitOptions = DelegationContext & {
  executionId: string
  terminal: RexTerminal
  /** Queues a synthetic report for the Execution through the durable outbox. */
  queueReport: (report: CreateExecutionReportInput) => Promise<void>
}

/** Classifies a Rex worker's end from what the forwarder observed. */
export function classifyRexExit(
  terminal: RexTerminal,
  launch: { harness: string; account: string; model: string } | undefined,
  now: number
): ExitClassification {
  return classifyExit({
    exitCode: terminal.exitCode,
    signal: terminal.signal,
    exitKnown: !terminal.lost,
    connected: true,
    // Rex workers connect to 876 themselves; only a missing status is lost.
    managed: false,
    outputTail: terminal.outputTail,
    reportResult: null,
    maxRuntimeMs: null,
    cause: terminal.stopReason ?? (terminal.lost ? 'lost' : 'exit'),
    detail: terminal.stopReason ? null : terminal.terminationReason,
    now,
    ...(launch ? { launch } : {}),
    buckets: createBucketMap(),
  })
}

/**
 * A Rex worker ended. It gets the exit classification, route suspension and
 * single fallback a process worker gets. A recovery report tells what is known
 * of a lost worker, and of one that its quota or sign-in stopped after the start.
 * Cancelled and maximum-runtime stops are classified as such and never fall back.
 */
export async function handleRexExit(options: HandleRexExitOptions) {
  const { executionId, terminal } = options
  const active = activeDelegations(options.engine).get(executionId)
  if (active && active.route.runtime !== 'rex') return
  const now = options.now?.() ?? nowSeconds()
  const classification = classifyRexExit(
    terminal,
    active
      ? {
          harness: active.route.harness,
          account: (
            await resolveRouteAccount(active.usage.host, active.route, {
              env: active.options.env,
            })
          ).label,
          model: active.route.model,
        }
      : undefined,
    now
  )
  const lost = classification.endReason === 'lost'
  const refused =
    classification.endReason === 'usage-limit' ||
    classification.endReason === 'auth'
  const recovery =
    terminal.report === 'none' && (lost || (refused && !terminal.startup))
  if (recovery)
    await options.queueReport(
      buildRecoveryReport({
        executionId,
        classification,
        exit: {
          at: now * 1000,
          code: terminal.exitCode,
          known: !terminal.lost,
          signal: terminal.signal,
          cause: lost ? 'lost' : 'exit',
          detail: terminal.terminationReason,
        },
        harness: active?.route.harness ?? 'Rex',
        durationMs: terminal.durationMs,
        lastActivity: null,
        changes: null,
        scope: { inScope: [], outsideScope: [], forbidden: [] },
        sharedTree: false,
        // The output stays on this machine; only the refusal goes along.
        outputTail: lost ? null : lastToolMessage(terminal.outputTail),
      })
    )
  await handleDelegationExit({
    ...options,
    classification,
    outputTail: terminal.outputTail,
    report: recovery ? 'recovery' : terminal.report === 'filed' ? 'worker' : null,
  })
}
