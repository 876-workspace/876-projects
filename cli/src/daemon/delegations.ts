import { createRetryAfterFetch } from './retry-after.js'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

import {
  createProjectsClient,
  delegationRoleSchema,
  type Brief,
  type ProjectsClient,
} from '@876/projects'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import {
  type DelegationStartResult,
  type LaunchTapParams,
} from '@876/projects/agent-daemon'
import {
  AGENT_FEATURES,
  effectiveFeature,
  featurePersonalKey,
  featurePolicyKey,
  removeTriggerWords,
  type FeaturePersonal,
  type FeaturePolicy,
} from '@876/projects/agent-features'
import {
  DELEGATION_RULE_KEYS,
  delegationRulesFromPreferences,
  type DelegationRules,
} from '@876/projects/delegation-policy'
import { briefSizeSchema, type BriefSize } from '@876/projects/preferences'
import type { DelegationRejectReason } from '@876/projects'
import type { AgentEndReason } from '@876/projects/agent-end-reason'
import {
  HARNESS_LAUNCH_PROFILES,
  type HarnessLaunchProfile,
} from '@876/projects/ai-catalog/seed'
import {
  buildRouteHealthScopeKey,
  sanitizeRouteHealthDetail,
  type AgentRouteHealth,
} from '@876/projects/route-health'
import {
  DEFAULT_TAP_LEVEL,
  TAP_LEVELS,
  type TapLevel,
} from '@876/projects/runtime/tap'

import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import { launchHarnessId } from '../harness.js'
import {
  buildDelegatedHarnessCommand,
  forwardCodexMcpEnv,
  headlessAccessFor,
  headlessAccessWarning,
  type DelegationSpec,
} from '../harnesses/command.js'
import { findBinary } from '../harnesses/shared.js'
import {
  createLaunchProjectsClient,
  type LaunchProjectsClient,
} from '../projects.js'
import { resolveDaemonCredentials } from './api.js'
import { machineConfig, readMachineId } from './machine.js'
import { cliClientIdentity } from '../version.js'
import { accountInstance } from './observer.js'
import { buildChildEnv } from './child-env.js'
import { nonInteractiveGitEnv } from './git-env.js'
import type { ExitClassification } from './classify.js'
import { startDelegationRefresh } from './credential-refresh.js'
import { parseNativeRef } from '@876/projects/agent-lineage'
import type { Engine, LaunchTapRuntime } from './engine.js'
import { createLaunchTapRegistration } from './launch-tap.js'
import type { ObserverTokens } from './taps/observer-tokens.js'
import {
  runPreflight,
  runWorkspaceInstall,
  type PreflightCode,
  type PreflightResult,
  type RunPreflightOptions,
} from './preflight.js'
import { headlessInstallEnv, ROOT_SANDBOX_ENV } from './root-sandbox.js'
import {
  clampDelegatedRoute,
  profileAccess,
  readDelegationAccess,
  unverifiedAccessMessage,
} from './delegation-access.js'
import { accountRefusal, clearAccountRefusal } from './account-refusal.js'
import { isRouteSuspended } from './route-suspension.js'
import {
  LaunchTargetError,
  resolveLaunchWithSdk,
  type InstallRoute,
  type LaunchTarget,
} from './launch-target.js'
import { parseQuotaReset } from './quota.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { createBucketMap, readBucketOverrides } from './buckets.js'
import { resolveRouteAccount } from './accounts.js'
import {
  createUsageDependencies,
  type UsageCandidate,
  type UsageStepDeps,
} from './usage-preflight.js'
import { accessWarnings, resolveLaunchAccess } from './launch/access.js'
import { issueLaunchToken } from './launch/token.js'
import {
  endReasonFor,
  rejectReasonForRexError,
  rejectReasonForStartCode,
} from './launch/reject-reasons.js'
import {
  buildWorkerPreamble,
  goalObjective,
  guardWorkerPrompt,
  loadLaunchBrief,
} from './launch/worker-prompt.js'
import { buildWorkerEnv, forwardInjectedEnv } from './launch/worker-env.js'
import { prepareWorkspace } from './launch/workspace.js'
import {
  recheckWorkspaceInstall,
  resolveLaunchRoute,
  runLaunchPreflight,
} from './launch/route.js'
import { startT3Delegation } from './runtimes/t3.js'
import { RexClient } from '../runtimes/rex-client.js'
import type { RexLaunchMetadata } from '../runtimes/rex-forwarder.js'
import { RexLaunchError, runInRex } from '../runtimes/rex-runner.js'
import { recordRexBinding, startRexRecipe } from './rex-recipe-launcher.js'
import { scopedWorkerCommand } from './processes.js'
import { formatEndNotice } from './notices.js'

/** Marks the single automatic retry so it never falls back again. */
const FALLBACK_NOTE_PREFIX = 'fallback after'

/** Project calls the daemon makes for managed delegations. */
export type DelegationApi = {
  /** Base URL of the Projects API, passed to workers regardless of their HOME. */
  baseUrl?: string
  organizationId: string
  /** The person this daemon runs for; their personal feature choices apply. */
  userId?: string | null
  projects: ProjectsClient
  launch: LaunchProjectsClient
}

/** Stored credentials as SDK clients; null when nobody is logged in. */
export async function resolveDelegationApi(
  homeDir: string
): Promise<DelegationApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  if (!credentials) return null
  const { baseUrl, organizationId, userId, credential } = credentials
  const fetcher = createRetryAfterFetch()
  return {
    baseUrl,
    organizationId,
    userId,
    projects: createProjectsClient({
      baseUrl,
      credential,
      client: cliClientIdentity(),
      fetch: fetcher,
    }),
    launch: createLaunchProjectsClient(
      { baseUrl, organizationId },
      { credential, fetch: fetcher }
    ),
  }
}

export type ActiveDelegation = {
  routeName: string
  route: InstallRoute
  cwd: string
  hasExplicitTarget: boolean
  tokenId: string
  observerId: string | null
  observerCredentialId: string | null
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
): ReadonlyMap<string, ActiveDelegation> {
  return activeDelegationMap(engine)
}

/** Used by a forwarder created before the daemon's Engine exists. */
export function activeDelegationsOf(
  engine: () => Engine | undefined
): ReadonlyMap<string, ActiveDelegation> {
  return {
    get: (executionId) => {
      const current = engine()
      return current ? activeDelegationMap(current).get(executionId) : undefined
    },
    has: (executionId) => {
      const current = engine()
      return current ? activeDelegationMap(current).has(executionId) : false
    },
    entries: () => {
      const current = engine()
      return current
        ? activeDelegationMap(current).entries()
        : [][Symbol.iterator]()
    },
    keys: () => {
      const current = engine()
      return current ? activeDelegationMap(current).keys() : [][Symbol.iterator]()
    },
    values: () => {
      const current = engine()
      return current
        ? activeDelegationMap(current).values()
        : [][Symbol.iterator]()
    },
    forEach: (callback, thisArg) => {
      const current = engine()
      if (current) activeDelegationMap(current).forEach(callback, thisArg)
    },
    get size() {
      const current = engine()
      return current ? activeDelegationMap(current).size : 0
    },
    [Symbol.iterator]: () => {
      const current = engine()
      return current
        ? activeDelegationMap(current)[Symbol.iterator]()
        : [][Symbol.iterator]()
    },
  }
}

function activeDelegationMap(engine: Engine): Map<string, ActiveDelegation> {
  let map = activeByEngine.get(engine)
  if (!map) {
    map = new Map()
    activeByEngine.set(engine, map)
  }
  return map
}

const LIVE_CAPTURE_CACHE_TTL_SECONDS = 60
const liveCaptureCache = new Map<
  string,
  { level: TapLevel; expiresAt: number }
>()

/** Clears the cached project live-capture policy levels (used in tests). */
export function clearLiveCaptureCache(): void {
  liveCaptureCache.clear()
}

export type DelegationContext = {
  api: DelegationApi
  engine: Engine
  homeDir: string
  env?: Record<string, string | undefined>
  /** Unix seconds; tests pin it. */
  now?: () => number
  log?: (message: string) => void
  /** Preflight probes; tests replace the real harness and MCP checks. */
  probes?: RunPreflightOptions['probes']
  usage?: Omit<UsageStepDeps, 'now'>
  /** Shared in-memory observer token cache for credential revocation. */
  observerTokens?: ObserverTokens
  /** Waits between retries when recording a Rex worker's runtime binding. */
  bindingRetryDelaysMs?: readonly number[]
  recordRexLaunch?: (
    blockRef: string,
    executionId: string,
    pid: number | null,
    deadlineAt?: number,
    metadata?: RexLaunchMetadata
  ) => Promise<void>
  workerMemoryMaxMb?: number
}

export type StartDelegationOptions = DelegationContext & {
  executionId: string
  cwd?: string
  install?: boolean
  /** Create an isolated git worktree with dependencies installed before launching. */
  worktree?: boolean
  worktreeSetup?: import('@876/projects/agent-daemon').WorktreeSetup
  /** Hard runtime limit; overrides the profile's. */
  maxRuntimeMs?: number
  /** A file the worker writes its report to; resolved against the working directory. */
  reportPath?: string
  grants?: string[]
  capabilities?: string[]
  startupRetry?: boolean
  /** Routes freshly refused by the harness itself during this launch's retries. */
  freshRefusals?: AgentRouteHealth[]
}

const parseBriefSize = (size: unknown): BriefSize | null => {
  const parsed = briefSizeSchema.safeParse(size)
  return parsed.success ? parsed.data : null
}

const isFeaturePolicy = (value: unknown): value is FeaturePolicy =>
  value === 'allow' || value === 'ask' || value === 'disable'

const isFeaturePersonal = (value: unknown): value is FeaturePersonal =>
  value === 'inherit' || isFeaturePolicy(value)

const FEATURE_KEYS = [
  ...new Set(['codex-goals', ...AGENT_FEATURES.map((f) => f.key)]),
]

const PREFERENCE_KEYS = [
  ...DELEGATION_RULE_KEYS,
  ...FEATURE_KEYS.flatMap((key) => [
    featurePolicyKey(key),
    featurePersonalKey(key),
  ]),
]

/** Model and feature rules for the Execution's project; any failure means no rules (fail open). */
async function fetchDelegationPreferences(
  projects: ProjectsClient,
  organizationId: string,
  runId: string,
  keys: readonly string[] = PREFERENCE_KEYS,
  userId?: string | null
): Promise<{
  rules?: DelegationRules
  goal: FeaturePolicy
  allowedFeatures: string[]
  projectId: string | null
  runCreator: string | null
}> {
  let raw: readonly { key: string; value: unknown }[] | undefined
  let projectId: string | null = null
  let runCreator: string | null = null
  try {
    const run = await projects.delivery.runs.retrieve(organizationId, runId)
    if (!run.error) {
      projectId = run.data.projectId ?? null
      runCreator = run.data.createdByUserId ?? null
      const preferences = await projects.preferences.list(organizationId, {
        projectId: run.data.projectId,
        keys: [...keys],
        ...(userId ? { userId } : {}),
      })
      if (!preferences.error) raw = preferences.data
    }
  } catch {
    raw = undefined
  }
  const policyValue = (key: string, fallback: FeaturePolicy): FeaturePolicy => {
    const found = raw?.find((p) => p.key === featurePolicyKey(key))?.value
    return isFeaturePolicy(found) ? found : fallback
  }
  // Without a person the personal value cannot be resolved: it stays `inherit`.
  const personalValue = (key: string): FeaturePersonal => {
    if (!userId) return 'inherit'
    const found = raw?.find((p) => p.key === featurePersonalKey(key))?.value
    return isFeaturePersonal(found) ? found : 'inherit'
  }
  const goal = effectiveFeature(
    policyValue('codex-goals', 'allow'),
    personalValue('codex-goals')
  )
  const allowedFeatures = AGENT_FEATURES.filter(
    (f) =>
      effectiveFeature(
        policyValue(f.key, f.defaultPolicy),
        personalValue(f.key)
      ) === 'allow'
  ).map((f) => f.key)
  return {
    rules: raw ? delegationRulesFromPreferences(raw) : undefined,
    goal,
    allowedFeatures,
    projectId,
    runCreator,
  }
}

async function resolveLiveCaptureLevel(
  projects: ProjectsClient,
  organizationId: string,
  projectId: string | null,
  now: number
): Promise<TapLevel> {
  if (!projectId) return DEFAULT_TAP_LEVEL
  const cacheKey = `${organizationId}:${projectId}`
  const cached = liveCaptureCache.get(cacheKey)
  if (cached && now < cached.expiresAt) return cached.level
  try {
    const policy = await projects.delivery.policy?.retrieve?.(
      organizationId,
      projectId
    )
    const level = policy?.error ? undefined : policy?.data?.liveCapture
    if (level && (TAP_LEVELS as readonly string[]).includes(level)) {
      liveCaptureCache.set(cacheKey, {
        level,
        expiresAt: now + LIVE_CAPTURE_CACHE_TTL_SECONDS,
      })
      return level
    }
  } catch {
    // Fall back to the default capture level when the policy read fails.
  }
  return DEFAULT_TAP_LEVEL
}

const nowSeconds = () => Math.floor(Date.now() / 1000)

function matchesAttempt(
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
    usage.buckets
  ).suspended
}

function hostEnvironment(context: DelegationContext): HostEnvironment {
  return {
    ...hostEnvironmentFromProcess(context.env ?? process.env),
    homeDir: context.homeDir,
  }
}

/**
 * Starts a queued delegation Execution: resolves the launch route, runs
 * preflight, issues the delegation token, configures live capture,
 * builds the command with the worker preamble and launches it through the
 * daemon engine. Failures before launch are recorded as `startup_failed`.
 */
export async function startDelegation(
  options: StartDelegationOptions
): Promise<DelegationStartResult> {
  const { api, engine, executionId } = options
  const { organizationId, projects, launch } = api
  let cwd = options.cwd ?? process.cwd()
  const now = options.now?.() ?? nowSeconds()
  const host = hostEnvironment(options)
  const warnings: string[] = []

  const failStartup = async (
    result: Extract<DelegationStartResult, { ok: false }>,
    endReason: AgentEndReason
  ): Promise<DelegationStartResult> => {
    if (options.startupRetry) return result
    const reason = result.reason ?? rejectReasonForStartCode(result.code)
    if (reason) result = { ...result, reason }
    const endClass =
      endReason === 'usage-limit'
        ? 'quota'
        : endReason === 'auth'
          ? 'auth'
          : 'crash'
    const endDetail =
      endClass === 'quota' || endClass === 'auth'
        ? result.error.slice(0, 900)
        : result.error.slice(0, 300)
    const classification: ExitClassification = {
      outcome: 'failed',
      runtimeStatus: 'startup_failed',
      endReason,
      endDetail,
      endClass,
      quota:
        endClass === 'quota'
          ? { limitText: result.error, resetAt: null }
          : null,
    }
    await projects.delivery.delegation.runtimeUpdate(
      organizationId,
      executionId,
      {
        runtimeStatus: 'startup_failed',
        endReason,
        endDetail,
        endClass,
        quotaResetAt: null,
        endNotice: formatEndNotice({
          classification,
          account: result.route ?? execution.harnessKey ?? 'unknown',
          bucket: 'unknown',
          run: execution.runId,
          machine: (await machineConfig(options.homeDir)).label,
          cwd,
          executionId,
          changedFiles: 0,
          reportWritten: false,
          outputTail: result.error,
        }),
      }
    )
    return result
  }

  const executionResult = await projects.delivery.executions.retrieve(
    organizationId,
    executionId
  )
  if (executionResult.error)
    return {
      ok: false,
      executionId,
      error: executionResult.error.message,
    }
  const execution = executionResult.data
  // `--after` is recorded with the Execution when the delegation is created;
  // every start path reads it here so none can launch the worker early.
  const recorded = execution.parentExecutionId
    ? await projects.delivery.delegations.list(
        organizationId,
        execution.parentExecutionId,
        { taskId: executionId }
      )
    : null
  const snapshot = recorded?.data?.data.find(
    (status) => status.executionId === executionId
  )
  if (recorded && !snapshot)
    return await failStartup(
      {
        ok: false,
        executionId,
        error: `Could not read what ${executionId} waits for: ${recorded.error?.message ?? 'delegation was not found'}`,
      },
      'crashed'
    )
  const after = snapshot?.after ?? []
  const loaded = await loadLaunchBrief(
    projects,
    organizationId,
    execution,
    executionId
  )
  if (!loaded.ok)
    return await failStartup(
      { ok: false, executionId, error: loaded.error },
      'crashed'
    )
  const brief = loaded.brief

  const target: LaunchTarget = {
    harness: execution.harnessKey
      ? (launchHarnessId(execution.harnessKey) ?? execution.harnessKey)
      : undefined,
    account: snapshot?.requestedAccount,
    model: execution.rawModelIdentifier ?? undefined,
    effort: execution.rawReasoningEffort ?? undefined,
  }
  const hasExplicitTarget = Boolean(target.harness || target.model)
  const routing = await projects.agentConfiguration.routing(organizationId)
  const { rules, goal, allowedFeatures, projectId, runCreator } =
    await fetchDelegationPreferences(
      projects,
      organizationId,
      execution.runId,
      PREFERENCE_KEYS,
      api.userId
    )

  const routed = await resolveLaunchRoute(host, projects, organizationId, {
    // An effort alone still routes by role, at that effort.
    target: hasExplicitTarget || target.effort ? target : undefined,
    role: execution.role ?? undefined,
    policy: routing.data?.policy,
    rules,
    briefSize: parseBriefSize(brief.size),
    now,
  })
  if (!routed.ok)
    return await failStartup(
      { ok: false, executionId, code: routed.code, error: routed.error },
      'crashed'
    )
  const resolved = routed.resolved
  warnings.push(...resolved.warnings)
  const accessed = await resolveLaunchAccess(
    projects,
    organizationId,
    runCreator ?? api.userId ?? null,
    resolved.candidates,
    resolved.routeName
  )
  if (!accessed.ok)
    return await failStartup(
      { ok: false, executionId, code: accessed.code, error: accessed.error },
      'permission-denied'
    )
  const { permitted, unverified } = accessed
  let { name: routeName, route } =
    permitted.find((candidate) => candidate.name === resolved.routeName) ??
    permitted[0]!
  warnings.push(...accessWarnings(route, unverified))
  const fleet = await projects.delivery.fleet
    .retrieve(organizationId, { signal: AbortSignal.timeout(3000) })
    .catch(() => null)
  const usage: UsageStepDeps = {
    ...(options.usage ??
      createUsageDependencies({
        host,
        machineId: await import('./machine.js').then((m) =>
          m.machineId(options.homeDir)
        ),
        projects,
        organizationId,
      })),
    now,
    suspendedRoutes: fleet?.data?.suspendedRoutes ?? [],
  }
  const candidates = (
    await Promise.all(
      permitted.map(async (candidate) => ({
        ...candidate,
        accountRef: (
          await resolveRouteAccount(host, candidate.route, {
            env: options.env,
          })
        ).accountRef,
      }))
    )
  ).filter(
    (candidate) =>
      !options.freshRefusals?.length ||
      !matchesAttempt(candidate, options.freshRefusals, usage)
  )
  // An account the harness refused for billing or authentication stays out of
  // routing until a quota read or worker run clears it.
  const knownRoutes = [
    ...(usage.suspendedRoutes ?? []),
    ...(await usage.ledger.routes().catch(() => [])),
  ]
  const refusals = candidates.flatMap((candidate) => {
    const record = accountRefusal(
      knownRoutes,
      candidate.route.harness,
      candidate.accountRef
    )
    return record ? [{ candidate, record }] : []
  })
  // An earlier refusal is a reading, not a verdict: warn with its time and
  // try the candidates without one first (D17, D18).
  for (const { candidate, record } of refusals)
    warnings.push(
      `${candidate.name} was refused by the provider at ${new Date(record.observedAt * 1000).toISOString()} (${record.detail ?? 'authentication or billing refusal'}); launching anyway.`
    )
  const refusedNames = new Set(refusals.map((entry) => entry.candidate.name))
  const routable = [
    ...candidates.filter((candidate) => !refusedNames.has(candidate.name)),
    ...candidates.filter((candidate) => refusedNames.has(candidate.name)),
  ]
  let eligibleCandidates: UsageCandidate[] = routable
  const preflightOptions: RunPreflightOptions = {
    route,
    routeName,
    cwd,
    env: host,
    headless: true,
    skipWorkspaceInstallCheck: Boolean(
      options.worktree ||
      options.worktreeSetup ||
      route.workspaceStrategy === 'worktree'
    ),
    machineLabel: (await machineConfig(options.homeDir)).label,
    // The project's execution rules decide which routes may work on this Brief
    // before any quota is read or anything is sent to a worker.
    eligibility: {
      candidates: routable,
      check: async (candidates) => {
        const answer = await projects.delivery.executions.policyEligibility(
          organizationId,
          executionId,
          {
            candidates: candidates.map((candidate) => ({
              key: candidate.name,
              harness: candidate.route.harness,
              model: candidate.route.model,
              accountRef: candidate.accountRef ?? null,
            })),
          }
        )
        if (answer.error) throw new Error(answer.error.message)
        const allowed = new Set(
          answer.data.results
            .filter((result) => result.eligible)
            .map((result) => result.key)
        )
        eligibleCandidates = candidates.filter((candidate) =>
          allowed.has(candidate.name)
        )
        return answer.data.results
      },
    },
    usage: {
      candidates: routable,
      deps: usage,
    },
    now,
    probes: options.probes,
  }
  const preflight = await runLaunchPreflight(preflightOptions, {
    cwd,
    allowed: options.install,
  })
  if (!preflight.ok)
    return await failStartup(
      {
        ok: false,
        executionId,
        route: routeName,
        code: preflight.code,
        error: preflight.message ?? 'Preflight failed.',
        details: preflight.details,
      },
      endReasonFor(preflight.code)
    )
  if (preflight.chosen) {
    route = preflight.chosen.route
    routeName = preflight.chosen.name
  }
  const useIsolatedWorktree =
    route.runtime !== 't3' &&
    Boolean(
      options.worktree ||
      options.worktreeSetup ||
      route.workspaceStrategy === 'worktree'
    )
  if (
    preflightOptions.skipWorkspaceInstallCheck &&
    !useIsolatedWorktree &&
    route.runtime !== 't3'
  ) {
    const installCheck = await recheckWorkspaceInstall({
      route,
      routeName,
      cwd,
      env: host,
      probes: options.probes,
      install: options.install,
    })
    if (installCheck)
      return await failStartup(
        {
          ok: false,
          executionId,
          route: routeName,
          code: installCheck.code,
          error: installCheck.message ?? 'Preflight failed.',
          details: installCheck.details,
        },
        endReasonFor(installCheck.code)
      )
  }
  const workspace = await prepareWorkspace({
    executionId,
    cwd,
    isolated: useIsolatedWorktree,
    worktreeSetup: options.worktreeSetup,
    otherCwds: [...activeDelegations(engine)]
      .filter(([id]) => id !== executionId)
      .map(([, worker]) => worker.cwd),
    homeDir: options.homeDir,
    env: options.env,
  })
  if (!workspace.ok)
    return await failStartup(
      {
        ok: false,
        executionId,
        route: routeName,
        code: 'workspace-not-installed',
        error: workspace.error,
      },
      'crashed'
    )
  cwd = workspace.cwd
  const createdWorktree = workspace.createdWorktree
  warnings.push(...workspace.warnings)
  if (preflight.warning) warnings.push(preflight.warning)
  if (goal === 'ask' && route.harness === 'codex') {
    warnings.push(
      'Codex goal not requested: the codex:goals setting is "ask"; confirm with the user and retry with continuationNote "create a Codex goal".'
    )
  }
  const guardPrompt = (rawPrompt: string): string =>
    guardWorkerPrompt(rawPrompt, allowedFeatures, warnings)

  if (route.runtime === 't3') {
    if (after.length)
      return await failStartup(
        {
          ok: false,
          executionId,
          error:
            'A local process route is required to queue a delegation with --after.',
        },
        'crashed'
      )
    // T3 owns the thread after the same shared launch preparation as process launches.
    const machineId = await readMachineId(options.homeDir)
    const apiBaseUrl =
      api.baseUrl ??
      options.env?.PROJECTS_API_URL ??
      process.env.PROJECTS_API_URL
    const started = await startT3Delegation({
      executionId,
      organizationId,
      projects,
      launch,
      homeDir: options.homeDir,
      environmentUrl: route.environmentUrl!,
      cwd,
      brief,
      execution: {
        runId: execution.runId,
        role: execution.role,
        parentExecutionId: execution.parentExecutionId,
        continuationNote: execution.continuationNote,
        assignedIssueId: execution.assignedIssueId,
      },
      route,
      routeName,
      initiatingUser: runCreator ?? api.userId ?? null,
      candidates: eligibleCandidates,
      env: options.env,
      apiBaseUrl,
      maxRuntimeMs: options.maxRuntimeMs ?? route.maxRuntimeMs,
      grants: options.grants ?? options.capabilities,
      capabilities: options.capabilities,
      allowedFeatures,
      goal,
      warnings,
      ...(machineId ? { machineId } : {}),
      harness: route.harness,
      providerInstanceId: route.providerInstanceId,
      model: route.model === 'default' ? undefined : route.model,
      workspaceStrategy: route.workspaceStrategy,
      now: options.now ? () => options.now!() * 1000 : undefined,
      log: options.log,
    })
    if (!started.ok)
      return await failStartup(
        {
          ok: false,
          executionId,
          route: routeName,
          ...(started.code ? { code: started.code } : {}),
          error: started.error,
        },
        started.endReason
      )
    return {
      ok: true,
      executionId,
      route: routeName,
      ...effectiveRoute(route),
      state: 'running',
      warnings,
      ...(preflight.chose ? { chose: preflight.chose } : {}),
      admission: {
        ...(machineId ? { machineId } : {}),
        machineLabel: (await machineConfig(options.homeDir)).label,
        decision: 'admitted',
        reasonCode: null,
        reason: null,
      },
    }
  }

  const maxRuntimeMs = options.maxRuntimeMs ?? route.maxRuntimeMs
  const issued = await issueLaunchToken({
    launch,
    executionId,
    parentExecutionId: execution.parentExecutionId,
    maxRuntimeMs,
    grants: options.grants,
    capabilities: options.capabilities,
    warnings,
  })
  if (!issued.ok)
    return await failStartup(
      { ok: false, executionId, route: routeName, error: issued.error },
      'crashed'
    )
  const { token, stopRefresh } = issued

  const access =
    route.access === 'standard' ? 'standard' : headlessAccessFor(route.harness)
  const accessWarning =
    route.access === 'standard'
      ? undefined
      : headlessAccessWarning(route.harness)
  if (accessWarning) warnings.push(accessWarning)

  const spec: DelegationSpec = {
    taskId: execution.taskId ?? executionId,
    briefId: brief.id,
    harness: route.harness,
    model: target.model ?? route.model,
    effort: target.effort ?? route.effort,
    role: execution.role ?? undefined,
    access,
    cwd,
    timeoutMs: maxRuntimeMs,
  }
  const prompt = guardPrompt(
    buildWorkerPreamble({
      brief,
      cwd,
      continuationNote: execution.continuationNote,
      includeBriefBody: Boolean(preflight.mcpToolsMissing),
      harness: route.harness,
      goal,
    })
  )
  const launchProfile: HarnessLaunchProfile =
    HARNESS_LAUNCH_PROFILES[route.harness]
  const nativeSessionId =
    launchProfile.tap.mode === 'stream' && launchProfile.tap.sessionIdFlag
      ? randomUUID()
      : undefined
  const command = buildDelegatedHarnessCommand(spec, prompt, {
    nativeSessionId,
    args: route.args,
    claudeConfigDir: route.env?.CLAUDE_CONFIG_DIR,
  })
  const liveCapture = await resolveLiveCaptureLevel(
    projects,
    organizationId,
    projectId,
    now
  )

  const apiBaseUrl =
    api.baseUrl ?? options.env?.PROJECTS_API_URL ?? process.env.PROJECTS_API_URL
  const { injection, childEnv } = buildWorkerEnv({
    executionId,
    runId: execution.runId,
    briefId: brief.id,
    organizationId,
    assignedIssueId: execution.assignedIssueId,
    delegationToken: token.token,
    apiBaseUrl,
    cwd,
    route,
    homeDir: options.homeDir,
    env: options.env,
  })
  const activeEntry: ActiveDelegation = {
    routeName,
    route,
    cwd,
    hasExplicitTarget,
    tokenId: token.id,
    observerId: null,
    observerCredentialId: null,
    stopRefresh,
    usage,
    options,
    candidates: eligibleCandidates,
    metadataRecorded: false,
  }
  activeDelegationMap(engine).set(executionId, activeEntry)
  if (childEnv.error) {
    await settleDelegation(engine, api, executionId, options.observerTokens)
    return await failStartup(
      {
        ok: false,
        executionId,
        route: routeName,
        error: childEnv.error,
      },
      'crashed'
    )
  }
  if (host.platform === 'win32') {
    const binary = await findBinary(
      hostEnvironmentFromProcess(childEnv.env, host.platform),
      launchProfile.binaries
    )
    if (!binary) {
      await settleDelegation(engine, api, executionId, options.observerTokens)
      return await failStartup(
        {
          ok: false,
          executionId,
          route: routeName,
          code: 'harness-unavailable',
          error: `Harness binary not found for ${route.harness}: ${launchProfile.binaries.join(', ')}`,
        },
        'crashed'
      )
    }
    command[0] = binary
  }

  const launchTap: LaunchTapParams | undefined =
    launchProfile.tap.mode === 'stream'
      ? {
          harness: route.harness,
          harnessVersion: preflight.harnessVersion ?? null,
          organizationId,
          projectId,
          level: liveCapture,
          ...(nativeSessionId ? { nativeSessionId } : {}),
        }
      : undefined
  const tapRegistration = launchTap
    ? createLaunchTapRegistration({
        launch,
        observerTokens: options.observerTokens,
        now: () => (options.now ? options.now() * 1000 : Date.now()),
        ...(options.log ? { log: options.log } : {}),
        executionId,
        onObserverCleared: () => {
          activeEntry.observerId = null
          activeEntry.observerCredentialId = null
        },
      })
    : undefined
  const tapRuntime: LaunchTapRuntime | undefined = tapRegistration
    ? {
        registerObserver: (input) =>
          tapRegistration.registerObserver(input),
        revokeObserverCredential: (id) =>
          tapRegistration.revokeObserverCredential(id),
        observerTokens: options.observerTokens,
        onObserverCleared: tapRegistration.onObserverCleared,
      }
    : undefined
  const resolvedAccount = await resolveRouteAccount(
    hostEnvironment(options),
    route,
    { env: options.env }
  )
  const resolvedReportPath = options.reportPath
    ? resolve(cwd, options.reportPath)
    : null
  const nativeHarness =
    route.harness === 'claude' ? 'claude-code' : route.harness
  const nativeRef = nativeSessionId
    ? `${nativeHarness}:${nativeSessionId}`
    : null
  const rexMetadata: RexLaunchMetadata = {
    cwd,
    reportPath: resolvedReportPath,
    harness: route.harness,
    accountRef: resolvedAccount.accountRef,
    usageAccount: resolvedAccount.label,
    nativeRef: nativeRef && parseNativeRef(nativeRef) ? nativeRef : null,
    ...(launchTap ? { tap: launchTap } : {}),
    ...(tapRuntime ? { tapRuntime } : {}),
  }

  if (route.runtime === 'rex') {
    const client = new RexClient()
    let started: Awaited<ReturnType<typeof startRexRecipe>>
    try {
      // The Rex forwarder may already have closed a finished dependency block.
      const pending: string[] = []
      const blocks = after.length ? await client.list() : []
      for (const dependency of after) {
        const block = blocks.find((item) => item.label === dependency)
        if (block) {
          pending.push(block.block_id)
          continue
        }
        const result = await projects.delivery.executions.retrieve(
          organizationId,
          dependency
        )
        if (!result.data?.finishedAt) pending.push(dependency)
      }
      const memoryMaxMb =
        options.workerMemoryMaxMb ??
        (await machineConfig(options.homeDir)).workerMemoryMaxMb
      const workerCommand = forwardInjectedEnv(command, injection)
      const worker = memoryMaxMb
        ? scopedWorkerCommand(workerCommand, executionId, undefined, {
            memoryMaxMb,
          })
        : workerCommand
      if (options.recordRexLaunch) {
        started = await runInRex(
          {
            executionId,
            label: executionId,
            cwd,
            command: worker,
            env: childEnv.env,
            after: pending,
            homeDir: options.homeDir,
          },
          client
        )
      } else {
        started = await startRexRecipe({
          homeDir: options.homeDir,
          client,
          executionId,
          label: executionId,
          cwd,
          command: worker,
          env: childEnv.env,
          after: pending,
        })
      }
    } catch (error) {
      await settleDelegation(engine, api, executionId, options.observerTokens)
      return await failStartup(
        {
          ok: false,
          executionId,
          route: routeName,
          ...(error instanceof RexLaunchError
            ? { reason: rejectReasonForRexError(error.kind) }
            : {}),
          error: error instanceof Error ? error.message : String(error),
        },
        'crashed'
      )
    }
    let bindingPending = false
    const resolvedAccount = await resolveRouteAccount(host, route, {
      env: options.env,
    })
    if (options.recordRexLaunch) {
      const deadlineAt = maxRuntimeMs
        ? (options.now ? options.now() * 1000 : Date.now()) + maxRuntimeMs
        : undefined
      try {
        await options.recordRexLaunch(
          started.blockRef,
          executionId,
          started.pid,
          deadlineAt,
          {
            ...rexMetadata,
            key: executionId,
            runId: execution.runId,
            parentExecutionId: execution.parentExecutionId ?? '',
            briefId: brief.id,
            memoryMb: route.minMemoryMb ?? 1500,
            after,
            join: snapshot?.join === true,
            model: target.model ?? route.model,
          }
        )
        const observerId = tapRegistration?.getObserverId()
        if (observerId) activeEntry.observerId = observerId
        activeEntry.metadataRecorded = true
      } catch (error) {
        activeEntry.metadataRecorded = true
        await settleDelegation(engine, api, executionId, options.observerTokens)
        return await failStartup(
          {
            ok: false,
            executionId,
            route: routeName,
            error: error instanceof Error ? error.message : String(error),
          },
          'crashed'
        )
      }
    } else {
      const binding = await recordRexBinding({
        projects,
        organizationId,
        homeDir: options.homeDir,
        executionId,
        blockRef: started.blockRef,
        pid: started.pid,
        harness: route.harness,
        model: target.model ?? route.model,
        retryDelaysMs: options.bindingRetryDelaysMs,
      })
      if (binding.bindingRecorded) {
        activeDelegationMap(engine).delete(executionId)
        await stopRefresh()
      } else {
        // The worker is running. Keep the delegation active so its credentials
        // stay valid, and have the daemon retry the binding until Projects accepts it.
        bindingPending = true
        warnings.push(
          `Rex block ${started.blockRef} is running, but Projects has not recorded its runtime binding (${binding.error}). The daemon will keep retrying.`
        )
        try {
          await engine.queueRuntimeUpdate(
            executionId,
            `ru:${executionId}:rex-binding`,
            {
              provider: 'rex',
              authority: 'projects',
              runtimeStatus: 'running',
              threadRef: started.blockRef,
              ...(started.pid ? { pid: started.pid } : {}),
              ...(binding.machineId ? { machineId: binding.machineId } : {}),
              metadata: { rexRef: started.blockRef },
            }
          )
        } catch {
          /* The warning above still tells the caller the binding is pending. */
        }
      }
    }
    return {
      ok: true,
      executionId,
      route: routeName,
      ...effectiveRoute(route),
      state: 'running',
      warnings,
      ...(bindingPending ? { bindingPending: true as const } : {}),
      ...(createdWorktree ? { cwd } : {}),
      ...(preflight.chose ? { chose: preflight.chose } : {}),
    }
  }

  const launchRuntime: LaunchTapRuntime = {
    ...(tapRuntime ?? {}),
    installEnv: headlessInstallEnv(route),
    harnessVersion: preflight.harnessVersion ?? null,
  }

  let launched
  try {
    launched = await engine.launch(
      {
        runId: execution.runId,
        executionId,
        parentExecutionId: execution.parentExecutionId ?? undefined,
        briefId: brief.id,
        command: forwardInjectedEnv(command, injection),
        env: childEnv.env,
        cwd,
        maxRuntimeMs,
        ...(after.length ? { after } : {}),
        join: snapshot?.join === true,
        minMemoryMb: route.minMemoryMb,
        route: routeName,
        harness: route.harness,
        model: route.model,
        usageAccount: resolvedAccount.label,
        accountRef: resolvedAccount.accountRef,
        account:
          accountInstance(
            route.harness,
            { ...process.env, ...(options.env ?? {}), ...(route.env ?? {}) },
            options.homeDir
          ) ?? undefined,
        ...(resolvedReportPath ? { reportPath: resolvedReportPath } : {}),
        goalRequested:
          goalObjective({ brief, harness: route.harness, goal }) !== null,
        ...(launchTap ? { tap: launchTap } : {}),
      },
      launchRuntime
    )
  } catch (error) {
    await settleDelegation(engine, api, executionId, options.observerTokens)
    throw error
  }
  return {
    ok: true,
    executionId,
    route: routeName,
    ...effectiveRoute(route),
    state: launched.state,
    warnings: [...warnings, ...launched.warnings],
    ...(createdWorktree ? { cwd } : {}),
    ...(launched.queuedReason ? { queuedReason: launched.queuedReason } : {}),
    ...(launched.admission ? { admission: launched.admission } : {}),
    ...(preflight.chose ? { chose: preflight.chose } : {}),
  }
}

/** The harness, model and effort a launch runs with, for its summary. */
function effectiveRoute(route: InstallRoute): {
  harness: string
  model: string
  effort?: string
} {
  return {
    harness: route.harness,
    model: route.model,
    ...(route.effort ? { effort: route.effort } : {}),
  }
}

/** Stops token renewal and revokes the credentials issued for a launch. */
async function settleDelegation(
  engine: Engine,
  api: DelegationApi,
  executionId: string,
  observerTokens?: ObserverTokens
): Promise<ActiveDelegation | undefined> {
  const active = activeDelegationMap(engine)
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
  if (delegation.observerId) observerTokens?.forget(delegation.observerId)
  return delegation
}

/** The Rex forwarder owns exit evidence and releases a launch's credentials. */
export async function settleRexDelegation(engine: Engine, executionId: string) {
  const active = activeDelegationMap(engine).get(executionId)
  if (active?.route.runtime === 'rex') {
    await settleDelegation(
      engine,
      active.options.api,
      executionId,
      active.options.observerTokens
    )
  }
}

export type HandleDelegationExitOptions = DelegationContext & {
  executionId: string
  classification: ExitClassification
  outputTail: string
  startup?: boolean
  evidenceOnly?: boolean
}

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
    ? activeDelegationMap(options.engine).get(executionId)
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
      const scopeKey = buildRouteHealthScopeKey({
        harnessKey: route.harness,
        accountRef,
        model: null,
        bucket: reason === 'quota' ? bucket : null,
      })
      const record: AgentRouteHealth = {
        id: `local:${scopeKey}`,
        scopeKey,
        harnessKey: route.harness,
        accountRef,
        model: null,
        bucket: reason === 'quota' ? bucket : null,
        status: 'suspended',
        reason,
        resetAt: reason === 'auth' ? null : resetAt,
        detail: sanitizeRouteHealthDetail(
          classification.endDetail ?? options.outputTail
        ),
        observedByExecutionId: executionId,
        observedAt,
        createdAt: observedAt,
        updatedAt: observedAt,
      }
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
  const { rules: fallbackRules } = await fetchDelegationPreferences(
    api.projects,
    api.organizationId,
    failed.data.runId,
    ['delegation.autoFallback']
  )
  if (fallbackRules?.autoFallback === 'never') return false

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
      continuationNote: `${FALLBACK_NOTE_PREFIX} ${reason} on ${routeName}. Continue in ${delegation.cwd}; read the recovery report for ${executionId} before resuming.`,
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
