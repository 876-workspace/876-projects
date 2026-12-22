import { rm, writeFile } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  findFleetAccount,
  launchRecipeInputSchema,
  type DelegationRejectReason,
  type LaunchRecipe,
} from '@876/projects'
import { daemonPaths, type WorktreeSetup } from '@876/projects/agent-daemon'
import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import {
  loadCatalog,
  launchableModels,
  matchModel,
  unknownModelMessage,
} from '../model-catalog.js'
import {
  buildDelegatedHarnessCommand,
  forwardCodexMcpEnv,
  headlessAccessFor,
} from '../harnesses/command.js'
import {
  removeWorkerPrompt,
  workerPromptInput,
} from '../harnesses/worker-prompt-input.js'
import type { DelegationApi } from './delegations.js'
import { buildWorkerPreamble } from './launch/worker-prompt.js'
import { resolveLaunchWithSdk, type LaunchTarget } from './launch-target.js'
import {
  readDelegationAccess,
  clampDelegatedRoute,
} from './delegation-access.js'
import { getHarnessAuthCheckCommand, runPreflight } from './preflight.js'
import {
  detectAccounts,
  readAccountsConfig,
  resolveRouteAccount,
} from './accounts.js'
import { launchHarnessId } from '../harness.js'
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
import { ensureEnvFileDir, sweepEnvFiles } from '../runtimes/env-files.js'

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

export async function resolveRecipeModel(
  api: DelegationApi,
  homeDir: string,
  harness: string | undefined,
  model: string
) {
  const { models } = await loadCatalog(homeDir, api, { refresh: true })
  if (harness) {
    const canonicalHarness = launchHarnessId(harness) ?? harness
    const hit = matchModel(models, canonicalHarness, model)
    if (!hit)
      throw new LaunchRecipeError(
        'invalid-model',
        unknownModelMessage(models, canonicalHarness, model),
        'invalid-config'
      )
    return hit
  }
  const harnesses = [...new Set(models.map((entry) => entry.harness))]
  const matches = harnesses.flatMap((id) => {
    const hit = matchModel(models, id, model)
    return hit ? [hit] : []
  })
  if (!matches.length) {
    const valid = [
      ...new Set(
        harnesses.flatMap((id) =>
          launchableModels(models, id).map((entry) => entry.id)
        )
      ),
    ]
    throw new LaunchRecipeError(
      'invalid-model',
      `Unknown or retired model "${model}". Valid models: ${valid.join(', ')}.`,
      'invalid-config'
    )
  }
  const accounts = await readAccountsConfig(homeDir)
  return (
    matches.find((hit) =>
      Object.values(accounts.instances).some(
        (instance) => launchHarnessId(instance.harness) === hit.harness
      )
    ) ?? matches[0]!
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
}): Promise<PreparedLaunchRecipe> {
  const { api, executionId } = input
  const { projects, organizationId } = api
  const host = input.host ?? hostEnvironmentFromProcess()
  const ttlSeconds = input.maxRuntimeMs
    ? Math.min(86400, Math.max(60, Math.ceil(input.maxRuntimeMs / 1000)))
    : 7200
  // Env files of abandoned recipes outlive their credential by nothing.
  await sweepEnvFiles(
    await ensureEnvFileDir(host.homeDir),
    Date.now(),
    ttlSeconds * 1000
  )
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
  if (!execution.briefId || !execution.parentExecutionId)
    throw new LaunchRecipeError(
      'invalid-request',
      'Recipe requires a delegated Brief and parent execution.',
      'invalid-config'
    )
  const [briefResult, recorded, routing, run] = await Promise.all([
    projects.delivery.briefs.retrieve(organizationId, execution.briefId),
    projects.delivery.delegations.list(
      organizationId,
      execution.parentExecutionId,
      { taskId: executionId }
    ),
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
  if (target.model) {
    const requested = await resolveRecipeModel(
      api,
      host.homeDir,
      target.harness,
      target.model
    )
    target.model = requested.id
    if (!target.harness && !target.account) target.harness = requested.harness
  }
  const selected = await resolveLaunchWithSdk(host, projects, organizationId, {
    target,
    role: execution.role ?? undefined,
    policy: routing.data.policy,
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
  const model = await resolveRecipeModel(
    api,
    host.homeDir,
    route.harness,
    route.model
  )
  const account = await resolveRouteAccount(host, route)
  const eligible = await projects.delivery.executions.policyEligibility(
    organizationId,
    executionId,
    {
      candidates: [
        {
          key: selected.routeName,
          harness: route.harness,
          model: model.id,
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
  const warnings: string[] = []
  if (memory < DEFAULT_MIN_MEMORY_MB)
    warnings.push(
      `Live memory is ${Math.round(memory)} MB, below ${DEFAULT_MIN_MEMORY_MB} MB.`
    )
  const machine = await machineConfig(host.homeDir)
  const authCheck =
    route.authCheck ?? getHarnessAuthCheckCommand(route.harness) ?? undefined
  const login =
    route.harness === 'claude'
      ? 'claude auth login'
      : route.harness === 'codex'
        ? 'codex login'
        : `${route.harness} login`
  if (route.harness === 'agy' && route.runtime !== 't3' && !route.authCheck) {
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
    route: { ...route, model: model.id, authCheck },
    routeName: selected.routeName,
    cwd,
    env: host,
    headless: true,
    skipWorkspaceInstallCheck: true,
    skipMcp: true,
    machineLabel: machine.label,
    probes: {
      runAuthCheck: async (command, env) => {
        const result = await spawnRunner(host)(command, {
          env,
          timeoutMs: 10_000,
        })
        const signedOut = /"loggedIn"\s*:\s*false/.test(result.stdout)
        return {
          ok: !result.timedOut && result.exitCode === 0 && !signedOut,
          detail: signedOut ? 'Not logged in.' : result.stderr || result.stdout,
        }
      },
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
      preflight.code === 'auth-required' || preflight.code === 'auth-check-failed'
        ? 'invalid-credentials'
        : 'invalid-config'
    )
  }
  if (input.worktree || input.worktreeSetup) {
    cwd = (
      await prepareIsolatedWorktree({
        repoCwd: cwd,
        ...input.worktreeSetup,
        executionId,
        homeDir: host.homeDir,
        daemonDir: daemonPaths(host.homeDir).dir,
      })
    ).cwd
  }
  // The fleet read is advice (D18): when it fails the recipe carries a warning.
  const fleetResult = await projects.delivery.fleet
    .retrieve(organizationId)
    .catch((error: unknown) => ({
      data: null,
      error: { message: error instanceof Error ? error.message : String(error) },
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
    findFleetAccount(fleet.accounts ?? [], ref)?.label ?? ref
  const selectedAccount = labelFor(account.accountRef)
  const usage: LaunchRecipe['advice']['usage'] = (await ledger.read().catch(() => [])).map(
    (row) => {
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
    }
  )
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
  const exhausted = usage.find(
    (row) => row.account === selectedAccount && row.state === 'exhausted'
  )
  const alternative = usage.find(
    (row) => row.account !== selectedAccount && row.state === 'available'
  )
  const suggestion = exhausted
    ? `${exhausted.account} is exhausted${alternative ? `; ${alternative.account} has ${100 - (alternative.usedPercent ?? 0)}% remaining in its ${alternative.window} window` : ''}.`
    : null
  const issued = await api.launch.issueDelegationToken(executionId, {
    ttlSeconds,
    createdByExecutionId: execution.parentExecutionId,
    additionalCapabilities: input.grants,
    capabilities: input.capabilities,
  })
  if (issued.error || !issued.data)
    throw new LaunchRecipeError(
      'auth-required',
      'Projects could not issue the worker credential.',
      'invalid-credentials'
    )
  let envFile: string | undefined
  let workerCommand: string[] | undefined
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
    const prompt = buildWorkerPreamble({
      brief: briefResult.data,
      cwd,
      continuationNote: execution.continuationNote,
      harness: route.harness,
    })
    const command = (workerCommand = scopedWorkerCommand(
      await workerPromptInput(
        forwardCodexMcpEnv(
          buildDelegatedHarnessCommand(
            {
              taskId: execution.taskId ?? executionId,
              briefId: execution.briefId,
              harness: route.harness,
              model: model.rawModelIdentifier,
              effort: route.effort,
              access: 'trusted',
              cwd,
            },
            prompt,
            { claudeConfigDir: route.env?.CLAUDE_CONFIG_DIR }
          ),
          Object.keys(child.env).filter((key) => key.startsWith('PROJECTS_'))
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
    ))
    const recipeEnvFile = join(
      await ensureEnvFileDir(host.homeDir),
      `recipe-${randomUUID()}.env.json`
    )
    envFile = recipeEnvFile
    await writeFile(recipeEnvFile, JSON.stringify(child.env), {
      mode: 0o600,
      flag: 'wx',
    })
    const draft = launchRecipeInputSchema.parse({
      executionId,
      machine: machine.label,
      runtime: route.runtime === 't3' ? 't3' : (input.runtime ?? 'rex'),
      cwd,
      command,
      envFile: recipeEnvFile,
      route: {
        harness: route.harness,
        model: model.id,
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
          message: warnings.find((item) => item.startsWith('Live memory')) ?? null,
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
      execution.parentExecutionId,
      draft
    )
    if (recipe.error)
      throw new Error(
        `Projects could not build recipe: ${recipe.error.message}`
      )
    return { ...recipe.data, expiresAt: issued.data.expiresAt }
  } catch (error) {
    if (envFile) await rm(envFile, { force: true }).catch(() => undefined)
    await removeWorkerPrompt(workerCommand)
    await api.launch
      .revokeDelegationToken(issued.data.id)
      .catch(() => undefined)
    throw error
  }
}
