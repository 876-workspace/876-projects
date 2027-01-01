import { agentTypeRoute } from '@876/projects/agent-types'
import {
  fetchDelegationPreferences,
  LAUNCH_RULES_UNAVAILABLE,
  parseBriefSize,
} from './delegations.js'
import { launchAgentType, readOnlyLaunch } from './launch/agent-type.js'
import { rm, writeFile } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  launchRecipeInputSchema,
  type DelegationRejectReason,
  type LaunchRecipe,
} from '@876/projects'
import { daemonPaths, type WorktreeSetup } from '@876/projects/agent-daemon'
import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import { resolveCheckedLaunchModel } from '../model-catalog.js'
import {
  buildDelegatedHarnessCommand,
  codexMcpServerMissing,
  forwardCodexMcpEnv,
  headlessAccessFor,
} from '../harnesses/command.js'
import {
  discardWorkerPrompt,
  workerPromptInput,
} from '../harnesses/worker-prompt-input.js'
import type { DelegationApi } from './delegations.js'
import { delegationReader } from './independent.js'
import {
  discardLaunchRecord,
  writeLaunchRecord,
} from './launch/launch-record.js'
import {
  launchNativeRef,
  launchSessionId,
  launchTelemetry,
} from './launch/native-session.js'
import { configFolderEnv } from './session-artifacts.js'
import { buildLaunchPreamble } from './launch/worker-prompt.js'
import { rightsLine } from './launch-confirmation.js'
import {
  LaunchTargetError,
  resolveLaunchWithSdk,
  type LaunchTarget,
} from './launch-target.js'
import {
  readDelegationAccess,
  clampDelegatedRoute,
} from './delegation-access.js'
import {
  getHarnessAuthCheckCommand,
  harnessSignInCommand,
  runPreflight,
  runWorkspaceInstall,
} from './preflight.js'
import {
  describeInstallCommand,
  packageInstallCommand,
  packageStep,
} from './launch/packages.js'
import {
  detectAccounts,
  readInstallRoutes,
  resolveRouteAccount,
} from './accounts.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { launchModel } from '../model-token.js'
import { buildChildEnv } from './child-env.js'
import { headlessInstallEnv } from './root-sandbox.js'
import { nonInteractiveGitEnv } from './git-env.js'
import { machineConfig, machineId } from './machine.js'
import {
  availableMemoryMb,
  DEFAULT_MIN_MEMORY_MB,
  defaultWorkerMemoryMaxMb,
} from './queue.js'
import { scopedWorkerCommand } from './processes.js'
import { createUsageDependencies } from './usage-preflight.js'
import { spawnRunner } from './usage-collector.js'
import { prepareIsolatedWorktree } from './worktree.js'
import {
  credentialEnvFileName,
  ensureEnvFileDir,
  sweepEnvFiles,
} from '../runtimes/env-files.js'
import {
  DependencyWaitError,
  waitForWorkers,
  type WaitClock,
} from './dependency-wait.js'
import { delegationTtlSeconds } from './launch/token.js'

/**
 * The longest one credential of a Rex worker lasts. The daemon renews it until
 * the worker ends.
 */
const RENEWED_TTL_SECONDS = 7200

/**
 * A refusal on the recipe path. `reason` accepts only the three
 * DelegationRejectReason values, so a usage, quota, memory or capacity
 * refusal does not compile (D17). Runtime failures are not refusals.
 */
export class LaunchRecipeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly reason: DelegationRejectReason = 'invalid-config'
  ) {
    super(message)
    this.name = 'LaunchRecipeError'
  }
}

async function probeLogin(
  host: HostEnvironment,
  command: string[],
  env: Record<string, string>
) {
  const result = await spawnRunner(host)(command, { env, timeoutMs: 10_000 })
  const signedOut =
    !result.timedOut &&
    (/"loggedIn"\s*:\s*false/.test(result.stdout) ||
      /not (?:logged|signed) in|please (?:log|sign) in/i.test(
        `${result.stderr}\n${result.stdout}`
      ))
  return {
    signedOut,
    ok: !result.timedOut && result.exitCode === 0 && !signedOut,
    detail: signedOut ? 'Not logged in.' : result.stderr || result.stdout,
  }
}

/** A named install can be checked before Projects creates the child. */
export async function checkNamedInstall(
  host: HostEnvironment,
  account: string
) {
  const installs = await readInstallRoutes(host.homeDir)
  const route = Object.hasOwn(installs, account)
    ? installs[account]
    : Object.values(installs).find((item) => item.account === account)
  if (!route || route.runtime === 't3' || (route.apiKeyEnv && !route.authCheck))
    return
  const command = route.authCheck ?? getHarnessAuthCheckCommand(route.harness)
  if (!command) return
  const { signedOut } = await probeLogin(
    host,
    command,
    headlessInstallEnv(route)
  )
  const login = harnessSignInCommand(route.harness)
  if (signedOut)
    throw new LaunchRecipeError(
      'auth-required',
      `${account} is signed out on ${(await machineConfig(host.homeDir)).label}. ${login ? `Run ${login} for ${account}.` : 'Sign in there and retry.'}`,
      'invalid-credentials'
    )
}

export async function resolveRecipeModel(
  api: DelegationApi,
  homeDir: string,
  harness: string | undefined,
  model?: string
) {
  const decision = await resolveCheckedLaunchModel(
    homeDir,
    api,
    { ...(harness ? { harness } : {}), ...(model ? { model } : {}) },
    { refresh: true }
  )
  if (!decision.ok)
    throw new LaunchRecipeError(
      'invalid-model',
      decision.error,
      'invalid-config'
    )
  return decision
}

/** As the daemon reads it: without a person it cannot be resolved, so off. */
async function usageTrackingEnabled(
  api: DelegationApi,
  projectId: string
): Promise<boolean> {
  if (!api.userId) return false
  const result = await api.projects.preferences.list(api.organizationId, {
    projectId,
    userId: api.userId,
    keys: ['usage.tracking'],
  })
  return (
    result.data?.preferences.find((item) => item.key === 'usage.tracking')
      ?.value === 'on'
  )
}

/** A built recipe, with when the worker credential in its env file expires (Unix seconds). */
export type PreparedLaunchRecipe = LaunchRecipe & { expiresAt: number }

export async function buildLaunchRecipe(input: {
  api: DelegationApi
  executionId: string
  host?: HostEnvironment
  cwd?: string
  worktree?: boolean
  worktreeSetup?: WorktreeSetup
  maxRuntimeMs?: number
  runtime?: LaunchRecipe['runtime']
  grants?: string[]
  capabilities?: string[]
  /** Install packages first (true) or never (false); else the setting decides. */
  install?: boolean
  /** False for a recipe that is only printed: nothing starts from it here. */
  waitForAfter?: boolean
  /** How long `--after` may take before the launch gives up. */
  maxWaitMs?: number
  /** Stops a launch that is still waiting or installing. */
  signal?: AbortSignal
  waitClock?: WaitClock
}): Promise<PreparedLaunchRecipe> {
  const { api, executionId, signal } = input
  const { projects, organizationId } = api
  const host = input.host ?? hostEnvironmentFromProcess()
  const stopIfCancelled = () => {
    if (signal?.aborted)
      throw new DependencyWaitError('cancelled', 'The launch was canceled.')
  }
  // Env files of abandoned recipes go when their own credential expires.
  await sweepEnvFiles(await ensureEnvFileDir(host.homeDir))
  let cwd = resolve(input.cwd ?? process.cwd())
  const executionResult = await projects.delivery.executions.retrieve(
    organizationId,
    executionId
  )
  if (executionResult.error)
    throw new Error(
      `Projects could not read execution: ${executionResult.error.message}`
    )
  const execution = executionResult.data
  const launcherId = delegationReader(execution, executionId)
  if (!execution.briefId || !launcherId)
    throw new LaunchRecipeError(
      'invalid-request',
      'Recipe requires a delegated Brief and parent execution.',
      'invalid-config'
    )
  const [briefResult, recorded, routing, run] = await Promise.all([
    projects.delivery.briefs.retrieve(organizationId, execution.briefId),
    projects.delivery.delegations.list(organizationId, launcherId, {
      taskId: executionId,
    }),
    projects.agentConfiguration.routing(organizationId),
    projects.delivery.runs.retrieve(organizationId, execution.runId),
  ])
  if (briefResult.error || recorded.error || routing.error || run.error)
    throw new Error(
      'Projects could not verify the Brief, routing or worker access. Retry when Projects is reachable.'
    )
  const access = await readDelegationAccess(
    projects,
    organizationId,
    run.data.createdByUserId ?? api.userId ?? null
  )
  if (!access.verified)
    throw new LaunchRecipeError(
      'access-unverified',
      `Projects could not verify worker access: ${access.reason}`,
      'unauthorized'
    )
  const snapshot = recorded.data.data.find(
    (item) => item.executionId === executionId
  )
  if (!snapshot) throw new Error('Projects did not return the delegation.')
  const target: LaunchTarget = {
    harness: execution.harnessKey ?? undefined,
    model: execution.rawModelIdentifier ?? undefined,
    effort: execution.rawReasoningEffort ?? undefined,
    account: snapshot.requestedAccount ?? undefined,
  }
  const warnings: string[] = []
  let recordedModel = ''
  const accountTool =
    !target.harness && target.account
      ? launchHarnessId(target.account)
      : undefined
  if (target.model || target.harness || accountTool) {
    const requested = await resolveRecipeModel(
      api,
      host.homeDir,
      target.harness ?? accountTool,
      target.model
    )
    if (requested.warning) warnings.push(requested.warning)
    if (requested.omitModelFlag) {
      target.omitModelFlag = true
      recordedModel = requested.id
      if (requested.id) target.model = requested.id
      else target.model = undefined
    } else if (requested.id) {
      target.model = requested.id
      recordedModel = requested.id
    }
    if (
      !target.harness &&
      requested.harness &&
      (!target.account || accountTool)
    )
      target.harness = requested.harness
  }
  const preferences = await fetchDelegationPreferences(
    projects,
    organizationId,
    execution.runId,
    undefined,
    { homeDir: host.homeDir }
  )
  if (preferences.error !== null)
    throw new LaunchRecipeError(
      LAUNCH_RULES_UNAVAILABLE,
      preferences.error,
      'unauthorized'
    )
  const { rules, typeSettings } = preferences.data
  const agentType = launchAgentType(execution, typeSettings.types)
  const packages = packageStep({
    needsPackages: agentType.needsPackages,
    setting: typeSettings.packageInstall,
    ...(input.install !== undefined ? { flag: input.install } : {}),
  })
  const selected = await resolveLaunchWithSdk(host, projects, organizationId, {
    target,
    role: agentType.base,
    ...(agentType.route ? { typeRoute: agentTypeRoute(agentType.route) } : {}),
    policy: routing.data.policy,
    // The API checked a model that the launch names, by its catalog entry. A
    // route that is chosen here is checked here.
    ...(execution.rawModelIdentifier
      ? {}
      : { rules, briefSize: parseBriefSize(briefResult.data.size) }),
  }).catch((error: unknown) => {
    if (error instanceof LaunchTargetError) {
      throw new LaunchRecipeError(
        error.code,
        error.message,
        error.code === 'launch-rules-unavailable'
          ? 'unauthorized'
          : 'invalid-config'
      )
    }
    throw error
  })
  const route = clampDelegatedRoute(selected.route, access.mode)
  if (!route || access.mode !== 'trusted' || route.access === 'standard')
    throw new LaunchRecipeError(
      'access-unsupported',
      'Projects worker access policy does not permit full access on this route.',
      'unauthorized'
    )
  if (headlessAccessFor(route.harness) !== 'trusted')
    throw new LaunchRecipeError(
      'access-unsupported',
      `${route.harness} has no full-access launch flag in the catalog.`,
      'invalid-config'
    )
  const followUp = route.model
    ? await resolveRecipeModel(api, host.homeDir, route.harness, route.model)
    : {
        ok: true as const,
        harness: route.harness,
        id: recordedModel,
        rawModelIdentifier: recordedModel,
        omitModelFlag: true,
      }
  // The first check already accepted this model. Keep its decision to omit the
  // flag when the person named a tool and no model, even if the recorded
  // default is a catalog id the second check would otherwise pass through.
  const model = target.omitModelFlag
    ? {
        ...followUp,
        omitModelFlag: true as const,
        id: followUp.id || recordedModel,
        rawModelIdentifier: followUp.rawModelIdentifier || recordedModel,
      }
    : followUp
  if (model.warning && !warnings.includes(model.warning))
    warnings.push(model.warning)
  const recordedLaunch = launchModel({
    model: model.id || recordedModel,
    omitModelFlag: model.omitModelFlag,
  }).record
  const account = await resolveRouteAccount(host, route)
  const eligible = await projects.delivery.executions.policyEligibility(
    organizationId,
    executionId,
    {
      candidates: [
        {
          key: selected.routeName,
          harness: route.harness,
          model: recordedLaunch,
          accountRef: account.accountRef ?? null,
        },
      ],
    }
  )
  if (eligible.error || !eligible.data.results[0]?.eligible)
    throw new LaunchRecipeError(
      'policy-refused',
      'Projects could not authorize this worker route.',
      'unauthorized'
    )
  // Live memory is advice (D17): it warns and never refuses. The OS limit on
  // the worker itself (D06) is applied below through scopedWorkerCommand.
  const memory = await availableMemoryMb()
  if (memory < DEFAULT_MIN_MEMORY_MB)
    warnings.push(
      `Live memory is ${Math.round(memory)} MB, below ${DEFAULT_MIN_MEMORY_MB} MB.`
    )
  const machine = await machineConfig(host.homeDir)
  let authCheck = route.authCheck
  if (!authCheck) {
    if (route.apiKeyEnv) {
      const envFile = route.envFile ?? '(no envFile configured)'
      let installEnv: Record<string, string>
      try {
        installEnv = headlessInstallEnv(route)
      } catch (error) {
        const detail =
          error instanceof Error
            ? error.message
            : 'the env file could not be read'
        throw new LaunchRecipeError(
          'auth-required',
          `Cannot launch ${selected.routeName}: ${route.apiKeyEnv} could not be read for envFile ${envFile}. ${detail}`,
          'invalid-credentials'
        )
      }
      const workerEnv = buildChildEnv(
        nonInteractiveGitEnv(process.env),
        {},
        installEnv
      )
      if (workerEnv.error)
        throw new LaunchRecipeError('invalid-config', workerEnv.error)
      if (!workerEnv.env[route.apiKeyEnv]?.trim()) {
        const source = route.envFile
          ? `the worker environment or envFile ${route.envFile}`
          : 'the worker environment (no envFile configured)'
        throw new LaunchRecipeError(
          'auth-required',
          `Cannot launch ${selected.routeName}: ${route.apiKeyEnv} is not set in ${source}. Set ${route.apiKeyEnv} and retry.`,
          'invalid-credentials'
        )
      }
    } else {
      authCheck = getHarnessAuthCheckCommand(route.harness) ?? undefined
    }
  }
  const login =
    route.harness === 'claude'
      ? 'claude auth login'
      : route.harness === 'codex'
        ? 'codex login'
        : `${route.harness} login`
  if (
    route.harness === 'agy' &&
    route.runtime !== 't3' &&
    !route.authCheck &&
    !route.apiKeyEnv
  ) {
    const detected = await detectAccounts({
      ...host,
      homeDir: route.env?.HOME ?? host.homeDir,
    })
    if (!detected.some((item) => item.harness === 'agy'))
      throw new LaunchRecipeError(
        'auth-required',
        `Run ${login} for ${selected.routeName}.`,
        'invalid-credentials'
      )
  }
  const preflight = await runPreflight({
    route: {
      ...route,
      model: recordedLaunch ?? '',
      authCheck,
      ...(model.omitModelFlag ? { omitModelFlag: true } : {}),
    },
    routeName: selected.routeName,
    cwd,
    env: host,
    headless: true,
    skipWorkspaceInstallCheck: true,
    skipMcp: true,
    machineLabel: machine.label,
    probes: {
      runAuthCheck: (command, env) => probeLogin(host, command, env),
    },
  })
  if (!preflight.ok) {
    const instruction =
      preflight.code === 'auth-required' ||
      preflight.code === 'auth-check-failed'
        ? ` Run ${login} for ${selected.routeName}.`
        : ''
    throw new LaunchRecipeError(
      preflight.code ?? 'invalid-request',
      (preflight.message ?? 'Worker preflight failed.') + instruction,
      preflight.code === 'auth-required' ||
        preflight.code === 'auth-check-failed'
        ? 'invalid-credentials'
        : 'invalid-config'
    )
  }
  stopIfCancelled()
  if (input.worktree || input.worktreeSetup) {
    cwd = (
      await prepareIsolatedWorktree({
        ...(signal ? { signal } : {}),
        repoCwd: cwd,
        ...input.worktreeSetup,
        executionId,
        homeDir: host.homeDir,
        daemonDir: daemonPaths(host.homeDir).dir,
        installDeps: packages === 'install',
      })
    ).cwd
  }
  // The type's package step (Brief 05) for a folder without packages.
  if (
    packages !== 'none' &&
    existsSync(join(cwd, 'package.json')) &&
    !existsSync(join(cwd, 'node_modules'))
  ) {
    if (packages === 'ask') {
      const command = packageInstallCommand(cwd)
      throw new LaunchRecipeError(
        'workspace-not-installed',
        `The ${agentType.name} needs packages and ${cwd} has none. Launch again with install${command.ok ? `, or run ${describeInstallCommand(command.command)} there` : ''}.`,
        'invalid-config'
      )
    }
    if (packages === 'skip')
      warnings.push(`Started without packages: ${cwd} has none installed.`)
    else {
      const installed = await runWorkspaceInstall(cwd, {
        lockDir: daemonPaths(host.homeDir).dir,
        executionId,
        ...(signal ? { signal } : {}),
      })
      stopIfCancelled()
      if (!installed.ok)
        throw new LaunchRecipeError(
          'workspace-not-installed',
          `Packages could not be installed, so the ${agentType.name} was not started. ${installed.error ?? ''}`.trim(),
          'invalid-config'
        )
    }
  }
  // The fleet read is advice (D18): when it fails the recipe carries a warning.
  const fleetResult = await projects.delivery.fleet
    .retrieve(organizationId)
    .catch((error: unknown) => ({
      data: null,
      error: {
        message: error instanceof Error ? error.message : String(error),
      },
    }))
  if (fleetResult.error || !fleetResult.data)
    warnings.push(
      `Projects fleet unavailable: ${fleetResult.error?.message ?? 'no data'}.`
    )
  const fleet = {
    machines: fleetResult.data?.machines ?? [],
    accounts: fleetResult.data?.accounts ?? [],
  }
  // Phase 9 owns the shared fleet advice builder.
  const localMachineId = await machineId(host.homeDir)
  const ledger = createUsageDependencies({
    host,
    machineId: localMachineId,
    projects,
    organizationId,
  }).ledger
  const now = Date.now()
  const labelFor = (ref: string) =>
    fleet.accounts?.find((item) => item.accountRef === ref)?.label ?? ref
  const selectedAccount = labelFor(account.accountRef)
  const readings = await ledger.read().catch(() => [])
  const usage: LaunchRecipe['advice']['usage'] = readings.map((row) => {
    const stale = now - row.observedAt * 1000 > 300_000
    return {
      account: labelFor(row.accountRef),
      window: row.windowKind,
      usedPercent: row.usedPercent,
      state:
        stale ||
        row.unreadableReason ||
        (row.resetsAt !== null && row.resetsAt * 1000 <= now)
          ? 'unknown'
          : row.state === 'exhausted'
            ? 'exhausted'
            : (row.usedPercent ?? 0) >= 80
              ? 'low'
              : 'available',
      readAt: new Date(row.observedAt * 1000).toISOString(),
      stale,
    }
  })
  for (const label of new Set([
    selectedAccount,
    ...(fleet.accounts ?? []).map((item) => item.label),
  ])) {
    if (!usage.some((row) => row.account === label))
      usage.push({
        account: label,
        window: 'unknown',
        usedPercent: null,
        state: 'unknown',
        readAt: null,
        stale: true,
      })
  }
  const exhausted = readings.find(
    (row, index) =>
      row.accountRef === account.accountRef &&
      usage[index]?.state === 'exhausted'
  )
  const alternative = usage.find(
    (row) =>
      row.account !== selectedAccount &&
      row.state === 'available' &&
      row.usedPercent !== null &&
      !usage.some(
        (other) => other.account === row.account && other.state === 'exhausted'
      )
  )
  const reset = exhausted?.resetsAt
  const resetTime = reset
    ? `resets at ${new Date(reset * 1000).toISOString()}`
    : 'reset time unknown'
  const otherAccount =
    alternative && alternative.usedPercent !== null
      ? `; ${alternative.account} has ${100 - alternative.usedPercent}% remaining in its ${alternative.window} window`
      : ''
  const suggestion = exhausted
    ? `${selectedAccount} is exhausted (${exhausted.windowKind}, ${resetTime})${otherAccount}.`
    : null
  // Wait first: the credential and the longest runtime count from the start.
  const runtime =
    route.runtime === 't3' ? 't3' : (input.runtime ?? ('rex' as const))
  if (input.waitForAfter !== false && runtime === 'rex')
    await waitForWorkers({
      ...input.waitClock,
      api,
      after: snapshot.after ?? [],
      ...(input.maxWaitMs !== undefined ? { maxWaitMs: input.maxWaitMs } : {}),
      ...(signal ? { signal } : {}),
      cancelled: async () => {
        const own = await projects.delivery.executions
          .retrieve(organizationId, executionId)
          .catch(() => null)
        return Boolean(own?.data?.finishedAt)
      },
    })
  stopIfCancelled()
  // Only a Rex worker is followed by the daemon, which renews its credential.
  const ttlSeconds =
    runtime === 'rex'
      ? Math.min(RENEWED_TTL_SECONDS, delegationTtlSeconds(input.maxRuntimeMs))
      : delegationTtlSeconds(input.maxRuntimeMs)
  const issued = await api.launch.issueDelegationToken(executionId, {
    ttlSeconds,
    createdByExecutionId: execution.parentExecutionId ?? undefined,
    additionalCapabilities: input.grants,
    capabilities: input.capabilities,
  })
  if (issued.error || !issued.data)
    throw new LaunchRecipeError(
      'auth-required',
      'Projects could not issue the worker credential.',
      'invalid-credentials'
    )
  const rights = rightsLine(issued.data.extraCapabilities)
  if (rights) warnings.push(rights)
  let envFile: string | undefined
  let command: string[] | undefined
  try {
    const child = buildChildEnv(
      nonInteractiveGitEnv(process.env),
      {
        PROJECTS_EXECUTION_ID: executionId,
        PROJECTS_DELEGATION_TOKEN: issued.data.token,
        PROJECTS_RUN_ID: execution.runId,
        PROJECTS_BRIEF_ID: execution.briefId,
        PROJECTS_ORGANIZATION_ID: organizationId,
        ...(api.baseUrl ? { PROJECTS_API_URL: api.baseUrl } : {}),
        ...(execution.assignedIssueId
          ? { PROJECTS_ISSUE_ID: execution.assignedIssueId }
          : {}),
        INIT_CWD: cwd,
      },
      headlessInstallEnv(route)
    )
    if (child.error) throw new Error(child.error)
    const readOnly = readOnlyLaunch(agentType, route.harness)
    if (readOnly.warning) warnings.push(readOnly.warning)
    const prompt = buildLaunchPreamble({
      type: agentType,
      brief: briefResult.data,
      cwd,
      continuationNote: execution.continuationNote,
      harness: route.harness,
    })
    const nativeSessionId = launchSessionId(route.harness)
    let telemetryCredentialId: string | undefined
    // Only the Rex forwarder sees a recipe worker end and can revoke the
    // credential, so a recipe for another runtime goes without telemetry.
    if (runtime !== 'rex') {
      if (route.harness === 'claude')
        warnings.push(`request telemetry is off: a ${runtime} recipe`)
    } else {
      const telemetry = await launchTelemetry({
        executionId,
        harness: route.harness,
        harnessVersion: preflight.harnessVersion ?? null,
        nativeSessionId,
        projectId: run.data.projectId ?? null,
        env: child.env,
        launch: api.launch,
        trackingEnabled: (projectId) => usageTrackingEnabled(api, projectId),
        registerObserver: async (registration) => {
          const registered = await api.launch.registerObserver(registration)
          return registered.data
            ? { id: registered.data.id }
            : { refused: registered.error ?? 'unknown error' }
        },
        log: (message) => warnings.push(message),
      })
      if (telemetry) {
        Object.assign(child.env, telemetry.env)
        telemetryCredentialId = telemetry.credentialId
      }
    }
    // Before the block starts, so that the forwarder always finds it.
    if (runtime === 'rex')
      await writeLaunchRecord(host.homeDir, executionId, {
        cwd,
        harness: route.harness,
        accountRef: account.accountRef ?? null,
        usageAccount: account.label ?? null,
        nativeRef: launchNativeRef(route.harness, nativeSessionId),
        installEnv: configFolderEnv(child.env),
        ...(telemetryCredentialId ? { telemetryCredentialId } : {}),
        credential: {
          tokenId: issued.data.id,
          ...(execution.parentExecutionId
            ? { createdByExecutionId: execution.parentExecutionId }
            : {}),
          ttlSeconds,
          expiresAt: issued.data.expiresAt,
        },
        ...(input.maxRuntimeMs
          ? { deadlineAt: Date.now() + input.maxRuntimeMs }
          : {}),
      })
    command = scopedWorkerCommand(
      await workerPromptInput(
        forwardCodexMcpEnv(
          buildDelegatedHarnessCommand(
            {
              taskId: execution.taskId ?? executionId,
              briefId: execution.briefId,
              harness: route.harness,
              model: model.omitModelFlag ? undefined : model.rawModelIdentifier,
              omitModelFlag: model.omitModelFlag,
              effort: route.effort,
              access: 'trusted',
              ...(readOnly.readOnly ? { readOnly: true } : {}),
              cwd,
            },
            prompt,
            { nativeSessionId, claudeConfigDir: route.env?.CLAUDE_CONFIG_DIR }
          ),
          Object.keys(child.env).filter((key) => key.startsWith('PROJECTS_')),
          codexMcpServerMissing(child.env)
        ),
        route.harness,
        host.homeDir
      ),
      executionId,
      undefined,
      {
        memoryMaxMb:
          machine.workerMemoryMaxMb ??
          defaultWorkerMemoryMaxMb(totalmem() / 1024 / 1024),
      }
    )
    const recipeEnvFile = join(
      await ensureEnvFileDir(host.homeDir),
      credentialEnvFileName('recipe', issued.data.expiresAt, randomUUID())
    )
    envFile = recipeEnvFile
    await writeFile(recipeEnvFile, JSON.stringify(child.env), {
      mode: 0o600,
      flag: 'wx',
    })
    const draft = launchRecipeInputSchema.parse({
      executionId,
      machine: machine.label,
      runtime,
      cwd,
      command,
      envFile: recipeEnvFile,
      route: {
        harness: route.harness,
        model: recordedLaunch ?? '',
        effort: route.effort ?? null,
        account: route.account ?? account.accountRef ?? route.harness,
      },
      warnings,
      checks: [
        { name: 'model', ok: true, message: null },
        { name: 'login', ok: true, message: null },
        {
          name: 'memory',
          ok: memory >= DEFAULT_MIN_MEMORY_MB,
          message:
            warnings.find((item) => item.startsWith('Live memory')) ?? null,
        },
        { name: 'quota', ok: !exhausted, message: suggestion },
      ],
      advice: {
        usage,
        machine: {
          availableMemoryMb: memory,
          readAt: new Date(now).toISOString(),
          runningWorkers:
            fleet.machines
              .find((item) => item.id === localMachineId)
              ?.agents.filter((agent) => agent.state === 'running').length ?? 0,
        },
        suggestion,
      },
    })
    const recipe = await projects.delivery.delegations.recipe(
      organizationId,
      launcherId,
      draft
    )
    if (recipe.error)
      throw new Error(
        `Projects could not build recipe: ${recipe.error.message}`
      )
    stopIfCancelled()
    return { ...recipe.data, expiresAt: issued.data.expiresAt }
  } catch (error) {
    if (envFile) await rm(envFile, { force: true }).catch(() => undefined)
    await discardWorkerPrompt(command)
    await discardLaunchRecord({
      homeDir: host.homeDir,
      executionId,
      revoke: (id) => api.launch.revokeObserverCredential(id),
    })
    await api.launch
      .revokeDelegationToken(issued.data.id)
      .catch(() => undefined)
    throw error
  }
}
