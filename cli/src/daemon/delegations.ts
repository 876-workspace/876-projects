import { reportFileState } from './worker-file-report.js'
import { createRetryAfterFetch } from './retry-after.js'
import { withSavedPerson } from '../integration/credentials.js'
import { retryRejectedServiceToken } from '../integration/service-token-store.js'
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import {
  createProjectsClient,
  delegationRoleSchema,
  type Brief,
  type ProjectsClient,
} from '@876/projects'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import {
  daemonPaths,
  type DelegationStartResult,
  type LaunchTapParams,
} from '@876/projects/agent-daemon'
import { agentTypeRoute } from '@876/projects/agent-types'
import {
  AGENT_TYPE_PREFERENCE_KEYS,
  launchAgentType,
  readOnlyLaunch,
  typePreferences,
  type TypePreferences,
} from './launch/agent-type.js'
import { packageStep } from './launch/packages.js'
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
import {
  briefSizeSchema,
  type BriefSize,
  type ModelSelector,
} from '@876/projects/preferences'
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
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { launchModel } from '../model-token.js'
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
import {
  accountRefusal,
  describeInstall,
  installScope,
  otherInstallRefusals,
} from './account-refusal.js'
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
import {
  launchNativeRef,
  launchSessionId,
  launchTelemetry,
} from './launch/native-session.js'
import { delegationTtlSeconds, issueLaunchToken } from './launch/token.js'
import { waitForWorkers } from './dependency-wait.js'
import { delegationReader } from './independent.js'
import { rightsLine } from './launch-confirmation.js'
import {
  endReasonFor,
  rejectReasonForRexError,
  rejectReasonForStartCode,
} from './launch/reject-reasons.js'
import {
  buildLaunchPreamble,
  goalObjective,
  guardWorkerPrompt,
  loadLaunchBrief,
} from './launch/worker-prompt.js'
import {
  discardWorkerPrompt,
  workerPromptInput,
} from '../harnesses/worker-prompt-input.js'
import { buildWorkerEnv, forwardInjectedEnv } from './launch/worker-env.js'
import { prepareWorkspace } from './launch/workspace.js'
import {
  recheckWorkspaceInstall,
  resolveLaunchRoute,
  runLaunchPreflight,
  type LaunchPackages,
} from './launch/route.js'
import {
  activeDelegations,
  matchesAttempt,
  type ActiveDelegation,
  settleDelegation,
} from './launch/exit.js'
import { startT3Delegation } from './runtimes/t3.js'
import { RexClient } from '../runtimes/rex-client.js'
import type { RexLaunchMetadata } from '../runtimes/rex-forwarder.js'
import { RexLaunchError, runInRex } from '../runtimes/rex-runner.js'
import { recordRexBinding, startRexRecipe } from './rex-recipe-launcher.js'
import { scopedWorkerCommand } from './processes.js'
import { formatEndNotice } from './notices.js'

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
  const { baseUrl, organizationId, userId, actorUserId, credential } =
    credentials
  const fetcher = retryRejectedServiceToken(
    credential,
    withSavedPerson(actorUserId, createRetryAfterFetch())
  )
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

export const parseBriefSize = (size: unknown): BriefSize | null => {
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
  ...AGENT_TYPE_PREFERENCE_KEYS,
  ...FEATURE_KEYS.flatMap((key) => [
    featurePolicyKey(key),
    featurePersonalKey(key),
  ]),
]

const SETTINGS_TRIES = 3
const SETTINGS_TRY_TIMEOUT_MS = 3000
const SETTINGS_RETRY_DELAY_MS = 500

/** A saved read of the rules may serve an offline launch for this long. */
export const DELEGATION_RULES_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

const RULES_SEGMENT = /^[\w.-]+$/

type StoredLaunchRules = {
  organizationId: string
  projectId: string
  at: number
  allowed: ModelSelector[]
  denied: ModelSelector[]
  sizeLimits: { selector: ModelSelector; maxSize: BriefSize }[]
  maxDepth: number
  autoFallback: 'once' | 'never'
}

function rulesDirectory(
  homeDir: string,
  organizationId: string
): string | null {
  if (!RULES_SEGMENT.test(organizationId)) return null
  return join(homeDir, '.876', 'cache', 'delegation-rules', organizationId)
}

export function delegationRulesCachePath(
  homeDir: string,
  organizationId: string,
  projectId: string
): string | null {
  const dir = rulesDirectory(homeDir, organizationId)
  if (!dir || !RULES_SEGMENT.test(projectId)) return null
  return join(dir, `${projectId}.json`)
}

/** How old a saved read is, in words a warning can name. */
export function formatRuleAge(ageMs: number): string {
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (ageMs >= day) {
    const days = Math.floor(ageMs / day)
    return days === 1 ? '1 day' : `${days} days`
  }
  if (ageMs >= hour) {
    const hours = Math.floor(ageMs / hour)
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  const minutes = Math.max(0, Math.floor(ageMs / minute))
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}

function storedRules(value: unknown): StoredLaunchRules | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (
    typeof row.organizationId !== 'string' ||
    typeof row.projectId !== 'string' ||
    typeof row.at !== 'number' ||
    !Number.isFinite(row.at)
  )
    return null
  const rules = delegationRulesFromPreferences([
    { key: 'delegation.models.allowed', value: row.allowed },
    { key: 'delegation.models.denied', value: row.denied },
    { key: 'delegation.briefSizeLimits', value: row.sizeLimits },
    { key: 'delegation.maxDepth', value: row.maxDepth },
    { key: 'delegation.autoFallback', value: row.autoFallback },
  ])
  // Defaults would turn a broken file into "no rules". Every field must be present.
  if (
    !rules ||
    !Array.isArray(row.allowed) ||
    !Array.isArray(row.denied) ||
    !Array.isArray(row.sizeLimits) ||
    typeof row.maxDepth !== 'number' ||
    (row.autoFallback !== 'once' && row.autoFallback !== 'never')
  )
    return null
  return {
    organizationId: row.organizationId,
    projectId: row.projectId,
    at: row.at,
    allowed: rules.allowed as ModelSelector[],
    denied: rules.denied as ModelSelector[],
    sizeLimits: rules.sizeLimits as StoredLaunchRules['sizeLimits'],
    maxDepth: rules.maxDepth,
    autoFallback: rules.autoFallback,
  }
}

/**
 * Keeps one successful read of the rules, for this organization and Project.
 * The file is readable by its owner only. A write that fails does not fail the launch.
 */
export async function rememberDelegationRules(input: {
  homeDir: string
  organizationId: string
  projectId: string
  rules: DelegationRules
  now?: number
}): Promise<void> {
  const path = delegationRulesCachePath(
    input.homeDir,
    input.organizationId,
    input.projectId
  )
  if (!path) return
  const body: StoredLaunchRules = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    at: input.now ?? Date.now(),
    allowed: [...input.rules.allowed],
    denied: [...input.rules.denied],
    sizeLimits: input.rules.sizeLimits.map((limit) => ({
      selector: limit.selector,
      maxSize: limit.maxSize,
    })),
    maxDepth: input.rules.maxDepth,
    autoFallback: input.rules.autoFallback,
  }
  await mkdir(join(path, '..'), { recursive: true, mode: 0o700 })
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(body), { mode: 0o600 })
  await chmod(temp, 0o600)
  await rename(temp, path)
  await chmod(path, 0o600)
}

export type KeptLaunchRules =
  | { ok: true; rules: DelegationRules; projectId: string; ageMs: number }
  | { ok: false; message: string }

async function readRulesFile(
  path: string,
  organizationId: string,
  projectId: string,
  now: number
): Promise<KeptLaunchRules> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    const missing =
      error instanceof Error &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    return {
      ok: false,
      message: missing
        ? `No saved launch rules for ${organizationId}. An offline launch uses the rules this machine last read from Projects, and there are none.`
        : `Saved launch rules for ${organizationId} could not be read. An offline launch needs those rules, so it was refused.`,
    }
  }
  const stored = storedRules(parsed)
  if (!stored) {
    return {
      ok: false,
      message: `Saved launch rules for ${organizationId} could not be read. An offline launch needs those rules, so it was refused.`,
    }
  }
  if (stored.organizationId !== organizationId) {
    return {
      ok: false,
      message: `Saved launch rules belong to ${stored.organizationId}, not ${organizationId}. An offline launch was refused.`,
    }
  }
  if (stored.projectId !== projectId) {
    return {
      ok: false,
      message: `Saved launch rules are for Project ${stored.projectId}, not ${projectId}. An offline launch was refused.`,
    }
  }
  const ageMs = now - stored.at
  if (ageMs > DELEGATION_RULES_MAX_AGE_MS) {
    return {
      ok: false,
      message: `Saved launch rules for ${organizationId} are ${formatRuleAge(ageMs)} old, which is past 7 days. An offline launch was refused.`,
    }
  }
  return {
    ok: true,
    projectId,
    ageMs,
    rules: {
      allowed: stored.allowed,
      denied: stored.denied,
      sizeLimits: stored.sizeLimits,
      maxDepth: stored.maxDepth,
      autoFallback: stored.autoFallback,
    },
  }
}

/**
 * The last rules this machine read for the organization and Project.
 * Without a Project, the only saved Project of that organization is used.
 * No file, a broken file, a file older than 7 days, or another organization's
 * file is a refusal, and the message says which.
 */
export async function loadOfflineLaunchRules(input: {
  homeDir: string
  organizationId: string
  projectId?: string | null
  now?: number
}): Promise<KeptLaunchRules> {
  const now = input.now ?? Date.now()
  const dir = rulesDirectory(input.homeDir, input.organizationId)
  if (!dir) {
    return {
      ok: false,
      message: `No saved launch rules for ${input.organizationId}. An offline launch uses the rules this machine last read from Projects, and there are none.`,
    }
  }
  let projectId = input.projectId?.trim() || ''
  if (!projectId) {
    let names: string[] = []
    try {
      names = (await readdir(dir)).filter((name) => name.endsWith('.json'))
    } catch {
      names = []
    }
    if (names.length === 0) {
      return {
        ok: false,
        message: `No saved launch rules for ${input.organizationId}. An offline launch uses the rules this machine last read from Projects, and there are none.`,
      }
    }
    if (names.length > 1) {
      return {
        ok: false,
        message: `Saved launch rules exist for more than one Project of ${input.organizationId}, and this launch does not name one. An offline launch was refused.`,
      }
    }
    projectId = names[0]!.slice(0, -'.json'.length)
  }
  const path = delegationRulesCachePath(
    input.homeDir,
    input.organizationId,
    projectId
  )
  if (!path) {
    return {
      ok: false,
      message: `No saved launch rules for ${input.organizationId}. An offline launch uses the rules this machine last read from Projects, and there are none.`,
    }
  }
  return readRulesFile(path, input.organizationId, projectId, now)
}

export const LAUNCH_RULES_UNAVAILABLE = 'launch-rules-unavailable'

export type DelegationPreferences = {
  rules: DelegationRules
  goal: FeaturePolicy
  allowedFeatures: string[]
  projectId: string | null
  runCreator: string | null
  typeSettings: TypePreferences
}

/** One try: both reads, or why one of them failed. */
async function readPreferencesOnce(
  projects: ProjectsClient,
  organizationId: string,
  runId: string,
  userId: string | null | undefined
) {
  const signal = AbortSignal.timeout(SETTINGS_TRY_TIMEOUT_MS)
  try {
    const run = await projects.delivery.runs.retrieve(organizationId, runId, {
      signal,
    })
    if (run.error) return { data: null, error: run.error.message }

    const settings = await projects.preferences.list(
      organizationId,
      {
        projectId: run.data.projectId,
        keys: PREFERENCE_KEYS,
        ...(userId ? { userId } : {}),
      },
      { signal }
    )
    if (settings.error) return { data: null, error: settings.error.message }

    const { preferences } = settings.data
    const rules = delegationRulesFromPreferences(preferences)
    return rules
      ? { data: { run: run.data, preferences, rules }, error: null }
      : {
          data: null,
          error: 'a rule has a form this version does not know; update eight76',
        }
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * Model and feature rules for the Execution's project. A launch never goes on
 * without them: after three tries within ten seconds the answer is an error.
 */
export async function fetchDelegationPreferences(
  projects: ProjectsClient,
  organizationId: string,
  runId: string,
  userId?: string | null,
  remember?: { homeDir: string; now?: number }
): Promise<
  { data: DelegationPreferences; error: null } | { data: null; error: string }
> {
  let read = await readPreferencesOnce(projects, organizationId, runId, userId)
  for (let tries = 1; read.error !== null && tries < SETTINGS_TRIES; tries++) {
    await delay(SETTINGS_RETRY_DELAY_MS)
    read = await readPreferencesOnce(projects, organizationId, runId, userId)
  }
  if (read.error !== null)
    return {
      data: null,
      error: `The launch rules could not be read, so no worker was started. No rule was changed. Try again in a moment. Cause: ${read.error}`,
    }

  const { run, preferences, rules } = read.data
  if (remember?.homeDir && run.projectId) {
    await rememberDelegationRules({
      homeDir: remember.homeDir,
      organizationId,
      projectId: run.projectId,
      rules,
      ...(remember.now !== undefined ? { now: remember.now } : {}),
    }).catch(() => undefined)
  }
  const valueOf = (key: string) => preferences.find((p) => p.key === key)?.value
  const policyValue = (key: string, fallback: FeaturePolicy): FeaturePolicy => {
    const found = valueOf(featurePolicyKey(key))
    return isFeaturePolicy(found) ? found : fallback
  }
  // Without a person the personal value cannot be resolved: it stays `inherit`.
  const personalValue = (key: string): FeaturePersonal => {
    if (!userId) return 'inherit'
    const found = valueOf(featurePersonalKey(key))
    return isFeaturePersonal(found) ? found : 'inherit'
  }
  return {
    data: {
      rules,
      goal: effectiveFeature(
        policyValue('codex-goals', 'allow'),
        personalValue('codex-goals')
      ),
      allowedFeatures: AGENT_FEATURES.filter(
        (f) =>
          effectiveFeature(
            policyValue(f.key, f.defaultPolicy),
            personalValue(f.key)
          ) === 'allow'
      ).map((f) => f.key),
      projectId: run.projectId ?? null,
      runCreator: run.createdByUserId ?? null,
      typeSettings: typePreferences(preferences),
    },
    error: null,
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
    // No process ever ran: a startup reason keeps it a failed launch, not
    // unfinished work under its launcher.
    const recorded = endReason === 'crashed' ? 'startup-failed' : endReason
    const classification: ExitClassification = {
      outcome: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: recorded,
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
        endReason: recorded,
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
  const reader = delegationReader(execution, executionId)
  const recorded = reader
    ? await projects.delivery.delegations.list(organizationId, reader, {
        taskId: executionId,
      })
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

  const namedHarness = execution.harnessKey
    ? (launchHarnessId(execution.harnessKey) ?? execution.harnessKey)
    : undefined
  const namedModel = execution.rawModelIdentifier?.trim() || undefined
  const target: LaunchTarget = {
    harness: namedHarness,
    account: snapshot?.requestedAccount,
    model: namedModel,
    effort: execution.rawReasoningEffort ?? undefined,
    // A named tool with no model starts on the tool's own default.
    ...(namedHarness && !namedModel ? { omitModelFlag: true } : {}),
  }
  const hasExplicitTarget = Boolean(target.harness || target.model)
  const routing = await projects.agentConfiguration.routing(organizationId)
  const preferences = await fetchDelegationPreferences(
    projects,
    organizationId,
    execution.runId,
    api.userId,
    { homeDir: options.homeDir, now: now * 1000 }
  )
  if (preferences.error !== null)
    return await failStartup(
      {
        ok: false,
        executionId,
        code: LAUNCH_RULES_UNAVAILABLE,
        error: preferences.error,
      },
      'crashed'
    )
  const { rules, goal, allowedFeatures, projectId, runCreator, typeSettings } =
    preferences.data
  // One definition decides the instructions, rights and checks (Decision 1).
  const agentType = launchAgentType(execution, typeSettings.types)
  const packages: LaunchPackages = {
    cwd,
    step: packageStep({
      needsPackages: agentType.needsPackages,
      setting: typeSettings.packageInstall,
      ...(options.install !== undefined ? { flag: options.install } : {}),
    }),
    typeName: agentType.name,
    lockDir: daemonPaths(options.homeDir, options.env).dir,
    executionId,
  }

  const routed = await resolveLaunchRoute(host, projects, organizationId, {
    // An effort alone still routes by role, at that effort.
    target: hasExplicitTarget || target.effort ? target : undefined,
    role: agentType.base,
    ...(agentType.route ? { typeRoute: agentTypeRoute(agentType.route) } : {}),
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
  const localMachine = usage.machineId ?? (await readMachineId(options.homeDir))
  const refusals = candidates.flatMap((candidate) => {
    const install = installScope(
      localMachine,
      candidate.route.harness,
      candidate.route.env,
      host.homeDir
    )
    // Another install's sign-in failure never blocks this one: say so and go on.
    for (const other of otherInstallRefusals(
      knownRoutes,
      candidate.route.harness,
      candidate.accountRef,
      install
    ))
      warnings.push(
        `${candidate.name}: the install at ${describeInstall(other.bucket ?? '')} was refused sign-in at ${new Date(other.observedAt * 1000).toISOString()}; this install is not affected.`
      )
    const record = accountRefusal(
      knownRoutes,
      candidate.route.harness,
      candidate.accountRef,
      install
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
              model: launchModel(candidate.route).record,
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
  const preflight = await runLaunchPreflight(preflightOptions, packages)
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
      packages,
    })
    if (installCheck?.ok) warnings.push(installCheck.warning!)
    else if (installCheck)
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
  // A new worktree has no packages: the package step decides as for any folder.
  if (useIsolatedWorktree && packages.step === 'ask')
    return await failStartup(
      {
        ok: false,
        executionId,
        route: routeName,
        code: 'workspace-not-installed',
        error: `The ${agentType.name} needs packages and its new worktree has none. Launch again with --install.`,
      },
      endReasonFor('workspace-not-installed')
    )
  if (useIsolatedWorktree && packages.step === 'skip')
    warnings.push(
      'Started without packages: the new worktree has none installed.'
    )
  const workspace = await prepareWorkspace({
    executionId,
    cwd,
    isolated: useIsolatedWorktree,
    installDeps: packages.step === 'install',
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
  const recordedModel = launchModel(route).record
  const boundModel =
    launchModel({
      model: target.model ?? route.model,
      omitModelFlag: route.omitModelFlag,
    }).record ?? undefined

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
        role: agentType.base,
        parentExecutionId: execution.parentExecutionId,
        continuationNote: execution.continuationNote,
        assignedIssueId: execution.assignedIssueId,
      },
      route,
      agentType,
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
      model:
        recordedModel && recordedModel !== 'default'
          ? recordedModel
          : undefined,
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

  const rights = rightsLine(token.extraCapabilities)
  if (rights) warnings.push(rights)

  const access =
    route.access === 'standard' ? 'standard' : headlessAccessFor(route.harness)
  const accessWarning =
    route.access === 'standard'
      ? undefined
      : headlessAccessWarning(route.harness)
  if (accessWarning) warnings.push(accessWarning)
  const readOnly = readOnlyLaunch(agentType, route.harness)
  if (readOnly.warning) warnings.push(readOnly.warning)

  const spec: DelegationSpec = {
    taskId: execution.taskId ?? executionId,
    briefId: brief.id,
    harness: route.harness,
    model: route.omitModelFlag
      ? undefined
      : (target.model ?? recordedModel ?? undefined),
    ...(route.omitModelFlag ? { omitModelFlag: true } : {}),
    effort: target.effort ?? route.effort,
    role: agentType.base,
    access,
    ...(readOnly.readOnly ? { readOnly: true } : {}),
    cwd,
    timeoutMs: maxRuntimeMs,
  }
  const prompt = guardPrompt(
    buildLaunchPreamble({
      type: agentType,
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
  const nativeSessionId = launchSessionId(route.harness)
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
    telemetryCredentialId: null,
    stopRefresh,
    usage,
    options,
    candidates: eligibleCandidates,
    metadataRecorded: false,
  }
  activeDelegations(engine).set(executionId, activeEntry)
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
        registerObserver: (input) => tapRegistration.registerObserver(input),
        revokeObserverCredential: (id) =>
          tapRegistration.revokeObserverCredential(id),
        observerTokens: options.observerTokens,
        onObserverCleared: tapRegistration.onObserverCleared,
        forgetObserver: () => tapRegistration.forgetObserver(),
      }
    : undefined
  const telemetry = await launchTelemetry({
    executionId,
    harness: route.harness,
    harnessVersion: preflight.harnessVersion ?? null,
    nativeSessionId,
    projectId,
    env: childEnv.env,
    launch,
    trackingEnabled: (id) => engine.usageTrackingEnabled(id),
    registerObserver: async (registration) =>
      (await tapRegistration?.registerObserver(registration)) ?? null,
    log: (message) => options.log?.(`${executionId}: ${message}`),
  })
  if (telemetry) {
    Object.assign(childEnv.env, telemetry.env)
    activeEntry.telemetryCredentialId = telemetry.credentialId
  }
  const resolvedAccount = await resolveRouteAccount(
    hostEnvironment(options),
    route,
    { env: options.env }
  )
  const resolvedReportPath = options.reportPath
    ? resolve(cwd, options.reportPath)
    : null
  const rexMetadata: RexLaunchMetadata = {
    cwd,
    reportPath: resolvedReportPath,
    reportFileBefore: await reportFileState(cwd, resolvedReportPath),
    harness: route.harness,
    accountRef: resolvedAccount.accountRef,
    usageAccount: resolvedAccount.label,
    nativeRef: launchNativeRef(route.harness, nativeSessionId),
    ...(launchTap ? { tap: launchTap } : {}),
    ...(tapRuntime ? { tapRuntime } : {}),
  }

  if (route.runtime === 'rex') {
    const client = new RexClient()
    let started: Awaited<ReturnType<typeof startRexRecipe>>
    try {
      await waitForWorkers({ api, after })
      const memoryMaxMb =
        options.workerMemoryMaxMb ??
        (await machineConfig(options.homeDir)).workerMemoryMaxMb
      const workerCommand = await workerPromptInput(
        forwardInjectedEnv(command, injection, childEnv.env),
        route.harness,
        options.homeDir
      )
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
            model: boundModel,
            credential: {
              tokenId: token.id,
              ...(execution.parentExecutionId
                ? { createdByExecutionId: execution.parentExecutionId }
                : {}),
              ttlSeconds: delegationTtlSeconds(maxRuntimeMs),
              expiresAt: Number(token.expiresAt),
            },
          }
        )
        // The forwarder renews from here on, also after a daemon restart.
        await stopRefresh()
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
        model: boundModel,
        retryDelaysMs: options.bindingRetryDelaysMs,
      })
      if (binding.bindingRecorded) {
        activeDelegations(engine).delete(executionId)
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
  let workerCommand: string[] | undefined
  try {
    workerCommand = await workerPromptInput(
      forwardInjectedEnv(command, injection, childEnv.env),
      route.harness,
      options.homeDir
    )
    launched = await engine.launch(
      {
        runId: execution.runId,
        executionId,
        parentExecutionId: execution.parentExecutionId ?? undefined,
        briefId: brief.id,
        command: workerCommand,
        env: childEnv.env,
        cwd,
        maxRuntimeMs,
        ...(after.length ? { after } : {}),
        join: snapshot?.join === true,
        minMemoryMb: route.minMemoryMb,
        route: routeName,
        harness: route.harness,
        model: recordedModel ?? undefined,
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
    await discardWorkerPrompt(workerCommand)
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
