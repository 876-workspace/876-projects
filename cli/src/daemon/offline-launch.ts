import { mkdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

import { type CreateDelegationInput } from '@876/projects'
import { resolveAgentType } from '@876/projects/agent-types'
import { daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  discardWorkerPrompt,
  workerPromptInput,
} from '../harnesses/worker-prompt-input.js'
import type { HostEnvironment } from '../env.js'
import {
  buildDelegatedHarnessCommand,
  codexMcpServerMissing,
  forwardCodexMcpEnv,
  headlessAccessFor,
  headlessAccessWarning,
} from '../harnesses/command.js'
import {
  clampDelegatedRoute,
  profileAccess,
  unverifiedAccessMessage,
} from './delegation-access.js'
import { headlessInstallEnv, ROOT_SANDBOX_ENV } from './root-sandbox.js'
import { findBinary } from '../harnesses/shared.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import {
  resolveCheckedLaunchModel,
  readKeptModelFamilies,
} from '../model-catalog.js'
import { formatRuleAge, loadOfflineLaunchRules } from './delegations.js'
import type { BriefSize } from '@876/projects/preferences'
import { installConfigEnv, readAccountsForLaunch } from './accounts.js'
import { launchModel } from '../model-token.js'
import {
  mapResolvedLaunch,
  resolveLaunchTarget,
  withRequestedEffort,
  type InstallRoute,
  type LaunchTarget,
} from './launch-target.js'
import { buildChildEnv, OFFLINE_EXECUTION_ENV } from './child-env.js'
import { launchSessionId } from './launch/native-session.js'
import { nonInteractiveGitEnv } from './git-env.js'
import {
  offlineParentHint,
  readExitFile,
  recordOfflineExit,
  saveOfflineExecution,
} from './offline-executions.js'
import {
  checkLocalInstallBeforeLaunch,
  missingToolMessage,
  resolveHarnessModels,
  runWorkspaceInstall,
} from './preflight.js'
import {
  runExitPath,
  runLogPath,
  spawnManaged,
  terminateGroup,
} from './processes.js'
import { createUsageDependencies, runUsageStep } from './usage-preflight.js'
import { prepareIsolatedWorktree } from './worktree.js'

type LocalLaunch = {
  command: string[]
  cwd: string
  env: Record<string, string>
  injection: Record<string, string>
  route: InstallRoute
  prompt: string
}

type Options = {
  id: string
  organizationId: string
  outage: string
  /** Access the caller chose with `--access`; without it the route's own profile decides. */
  access?: 'standard' | 'trusted'
  parentExecutionId: string | null
  cwd: string
  request: Omit<CreateDelegationInput, 'parentExecutionId'>
  prompt?: string
  json: boolean
  install?: boolean
  worktree?: boolean
  worktreeSetup?: import('@876/projects/agent-daemon').WorktreeSetup
  reportPath?: string
  maxRuntimeMs?: number
  waitMs?: number
  attach?: (
    input: LocalLaunch
  ) => Promise<{ pid: number; startTime?: string | null }>
  stopAttached?: () => Promise<void>
  sessionName?: string
  /** Project whose saved rules apply. Without one, the only saved Project of the organization is used. */
  projectId?: string | null
  /** Size of the Brief, checked against the saved limits. An unknown size is named in a warning. */
  briefSize?: BriefSize | null
  /** Clock for the age of saved rules, milliseconds. Tests pin it. */
  now?: number
}

export async function launchOffline(
  env: HostEnvironment,
  out: { log(message: string): void; error?(message: string): void },
  options: Options
): Promise<number> {
  const warn = (message: string) => {
    if (options.json) (out.error ?? console.error)(message)
    else out.log(message)
  }
  try {
    const { id, request } = options
    if (request.after?.length)
      throw new Error(
        'Projects is unavailable. Cannot check --after dependencies. Retry when Projects is reachable.'
      )
    // Without 876 Projects only the built-in types can be resolved.
    const offlineType = resolveAgentType(request.role ?? 'implementer')
    if ('error' in offlineType)
      throw new Error(
        `${offlineType.error} Custom types need 876 Projects; launch again when it is reachable.`
      )
    let cwd = resolve(options.cwd)
    if (!(await stat(cwd).catch(() => null))?.isDirectory())
      throw new Error(`Working directory does not exist: ${cwd}`)
    const accounts = await readAccountsForLaunch(env, request.target?.account)
    const localModels: Record<string, string[]> = {}
    for (const instance of Object.values(accounts.instances)) {
      const harness = launchHarnessId(instance.harness)
      if (!harness) continue
      const installEnv = installConfigEnv(harness, instance, env.homeDir)
      const models = await resolveHarnessModels(
        harness,
        instance.accountKey,
        env,
        undefined,
        installEnv
      )
      if (models)
        localModels[harness] = [
          ...new Set([...(localModels[harness] ?? []), ...models]),
        ]
    }
    const availableHarnesses = (
      await Promise.all(
        Object.entries(HARNESS_LAUNCH_PROFILES).map(
          async ([harness, config]) =>
            (await findBinary(env, config.binaries)) ? harness : null
        )
      )
    ).filter((harness): harness is string => harness !== null)
    const instances = Object.values(accounts.instances)
    const namedAccount = request.target?.account
    const savedAccount = namedAccount
      ? (instances.find((instance) => instance.id === namedAccount) ??
        instances.find((instance) => instance.accountKey === namedAccount))
      : undefined
    const accountTool =
      namedAccount && !savedAccount ? launchHarnessId(namedAccount) : undefined
    const harnessForCheck =
      request.target?.harness ??
      (savedAccount ? launchHarnessId(savedAccount.harness) : undefined) ??
      accountTool
    let target: LaunchTarget | undefined = request.target
    if (target?.model || target?.harness || harnessForCheck) {
      const decision = await resolveCheckedLaunchModel(
        env.homeDir,
        {
          organizationId: options.organizationId,
          projects: {
            delivery: {
              catalog: {
                harnessModels: async () => {
                  throw new Error('offline')
                },
              },
            },
          },
        },
        {
          ...(harnessForCheck ? { harness: harnessForCheck } : {}),
          ...(target?.model ? { model: target.model } : {}),
        },
        { env, source: 'cache' }
      )
      if (!decision.ok) throw new Error(decision.error)
      if (decision.warning) warn(`Warning: ${decision.warning}`)
      if (decision.note) warn(decision.note)
      const inferredHarness =
        !target?.harness && (!namedAccount || accountTool)
          ? decision.harness
          : target?.harness
      target = {
        ...target,
        ...(inferredHarness ? { harness: inferredHarness } : {}),
        ...(decision.omitModelFlag
          ? {
              omitModelFlag: true,
              ...(decision.id ? { model: decision.id } : { model: undefined }),
            }
          : decision.id
            ? { model: decision.id }
            : {}),
      }
    }
    const kept = await loadOfflineLaunchRules({
      homeDir: env.homeDir,
      organizationId: options.organizationId,
      projectId: options.projectId,
      now: options.now,
    })
    if (!kept.ok) throw new Error(kept.message)
    const keptFamilies = await readKeptModelFamilies({
      homeDir: env.homeDir,
      organizationId: options.organizationId,
      now: options.now,
    })
    const resolved = mapResolvedLaunch(
      resolveLaunchTarget({
        target,
        role: offlineType.type.key,
        accounts,
        localModels,
        availableHarnesses,
        homeDir: env.homeDir,
        rules: kept.rules,
        briefSize: options.briefSize ?? null,
        modelFamilies: keptFamilies.families,
        ...(keptFamilies.problem ? { familyNote: keptFamilies.problem } : {}),
      })
    )
    for (const warning of resolved.warnings) warn(`Warning: ${warning}`)
    const explicit = Boolean(
      request.target?.harness ||
      request.target?.model ||
      request.target?.account
    )
    const candidates = explicit
      ? resolved.candidates
      : resolved.candidates.filter(
          (candidate) => candidate.route.runtime !== 't3'
        )
    const quota = candidates.length
      ? await runUsageStep(
          { candidates },
          {
            ...createUsageDependencies({ host: env, machineId: 'local' }),
            now: Math.floor(Date.now() / 1000),
          }
        )
      : null
    const routeName = quota?.chosen.name ?? resolved.routeName
    const selected = quota?.chosen.route ?? resolved.route
    if (quota?.warning) warn(quota.warning)
    const withEffort = withRequestedEffort(
      routeName,
      selected,
      request.target?.effort
    )
    // The outage never lowers access: use what the caller chose or what the
    // route's own profile says, and stop when neither is set.
    const access = profileAccess(withEffort, options.access)
    if (!access)
      throw new Error(unverifiedAccessMessage(options.outage, routeName, true))
    const route = clampDelegatedRoute({ ...withEffort, access }, access)
    if (!route)
      throw new Error(
        'Offline launch requires a local process harness that can enforce the chosen access.'
      )
    const launchProfile = HARNESS_LAUNCH_PROFILES[route.harness]
    if (!launchProfile || route.runtime === 't3')
      throw new Error(
        `Offline launch requires a local harness. Select one with --model, --harness or --account.`
      )
    const installCheck = await checkLocalInstallBeforeLaunch({
      env,
      cwd,
      resolved: { route, routeName },
      checkBinary: true,
      checkAuth: true,
      headless: !options.attach,
    })
    if (!installCheck.ok) {
      throw new Error(installCheck.message ?? 'Install preflight failed.')
    }
    const paths = daemonPaths(env.homeDir, process.env)
    if (
      options.worktree ||
      options.worktreeSetup ||
      route.workspaceStrategy === 'worktree'
    ) {
      const prepared = await prepareIsolatedWorktree({
        repoCwd: cwd,
        ...options.worktreeSetup,
        executionId: id,
        homeDir: env.homeDir,
        daemonDir: paths.dir,
        env: process.env,
      })
      cwd = prepared.cwd
    }
    const searchEnv = route.env?.PATH
      ? { ...env, pathDirs: route.env.PATH.split(env.pathSeparator) }
      : env
    const binary = await findBinary(searchEnv, launchProfile.binaries)
    if (!binary) throw new Error(missingToolMessage(route.harness))
    const parent = await offlineParentHint(
      env.homeDir,
      options.parentExecutionId
    )
    const injection = {
      [OFFLINE_EXECUTION_ENV]: id,
      ...(process.env.PROJECTS_DAEMON_DIR
        ? { PROJECTS_DAEMON_DIR: process.env.PROJECTS_DAEMON_DIR }
        : {}),
    }
    const child = buildChildEnv(
      nonInteractiveGitEnv(process.env),
      injection,
      headlessInstallEnv(route)
    )
    if (child.error) throw new Error(child.error)
    if (route.access === 'standard') delete child.env[ROOT_SANDBOX_ENV]
    // A launched harness is a new session even if the caller is Claude Code.
    for (const key of [
      'CLAUDECODE',
      'CLAUDE_CODE_ENTRYPOINT',
      'CLAUDE_CODE_SSE_PORT',
    ]) {
      if (!(key in (route.env ?? {}))) delete child.env[key]
    }
    const prompt = [
      options.prompt || request.task,
      request.briefId
        ? `Work on 876 Projects Brief ${request.briefId}. Use the instructions available locally while Projects is offline.`
        : undefined,
      request.scopePaths?.length
        ? `Scope: ${request.scopePaths.join(', ')}`
        : undefined,
      request.forbiddenPaths?.length
        ? `Forbidden paths: ${request.forbiddenPaths.join(', ')}`
        : undefined,
      options.reportPath
        ? `Write your report to ${options.reportPath}.`
        : undefined,
    ]
      .filter(Boolean)
      .join('\n\n')
    warn(
      `Warning: ${options.outage} Launching locally. Execution ${id} will sync when Projects is reachable and its parent or Run is known.`
    )
    warn(`Warning: Using launch rules saved ${formatRuleAge(kept.ageMs)} ago.`)
    if (request.briefId && !options.briefSize && kept.rules.sizeLimits.length)
      warn(
        'Warning: The size of the Brief is not known offline, so the saved size limits were not checked.'
      )
    const maxRuntimeMs = options.maxRuntimeMs ?? route.maxRuntimeMs
    if (maxRuntimeMs && (options.attach || options.waitMs === undefined))
      warn(
        'Warning: The detached offline launch has no daemon-enforced runtime limit.'
      )
    if (options.install) {
      const result = await runWorkspaceInstall(cwd)
      if (!result.ok)
        throw new Error(result.error ?? 'Workspace install failed.')
    }
    warn(
      `Warning: Worker preferences cannot be verified offline; using ${access} access ${options.access ? 'as requested with --access' : `from ${routeName} in ~/.876/accounts.json`}.`
    )
    const accessWarning =
      route.access === 'standard'
        ? undefined
        : headlessAccessWarning(route.harness)
    if (accessWarning) warn(`Warning: ${accessWarning}`)
    let command = options.attach
      ? [binary]
      : buildDelegatedHarnessCommand(
          {
            harness: route.harness,
            model: route.omitModelFlag ? undefined : route.model,
            omitModelFlag: route.omitModelFlag,
            effort: route.effort,
            access:
              route.access === 'standard'
                ? 'standard'
                : headlessAccessFor(route.harness),
            taskId: id,
            briefId: request.briefId ?? '',
          },
          prompt,
          {
            nativeSessionId: launchSessionId(route.harness),
            args: route.args,
            claudeConfigDir: route.env?.CLAUDE_CONFIG_DIR,
          }
        )
    if (!options.attach) {
      command[0] = binary
      command = await workerPromptInput(
        forwardCodexMcpEnv(
          command,
          Object.keys(injection),
          codexMcpServerMissing(child.env)
        ),
        route.harness,
        env.homeDir
      )
    }
    await mkdir(paths.runs, { recursive: true, mode: 0o700 })
    const startedAt = Date.now()
    const logFile = runLogPath(paths.runs, id)
    const attached = options.attach
      ? await options.attach({
          command,
          cwd,
          env: child.env,
          injection,
          route,
          prompt,
        })
      : null
    const spawned = attached
      ? null
      : await spawnManaged({
          command,
          cwd,
          env: child.env,
          logFile,
          exitFile: runExitPath(paths.runs, id),
          unref: true,
          inheritEnv: false,
        }).catch(async (error: unknown) => {
          await discardWorkerPrompt(command)
          throw error
        })
    const launched = attached ?? spawned!
    const recorded = launchModel(route).record
    const pidStartTime =
      launched.startTime === undefined
        ? await processStartTime(launched.pid)
        : launched.startTime
    try {
      await saveOfflineExecution(env.homeDir, {
        id,
        organizationId: options.organizationId,
        request: {
          ...request,
          ...(!request.briefId &&
          !options.parentExecutionId &&
          process.env.PROJECTS_RUN_ID
            ? { runId: process.env.PROJECTS_RUN_ID }
            : {}),
          target: {
            harness: route.harness,
            ...(recorded ? { model: recorded } : {}),
            ...(route.account ? { account: route.account } : {}),
            ...(route.effort ? { effort: route.effort } : {}),
          },
        },
        parent,
        harness: route.harness,
        model: recorded ?? '',
        effort: route.effort ?? null,
        ...(route.account ? { account: route.account } : {}),
        cwd,
        startedAt,
        pid: launched.pid,
        pidStartTime,
      })
    } catch (error) {
      if (attached) await options.stopAttached?.()
      else terminateGroup(launched.pid)
      throw error
    }
    if (options.json)
      out.log(
        JSON.stringify({
          ok: true,
          offline: true,
          localExecutionId: id,
          pid: launched.pid,
          ...(attached ? { session: options.sessionName } : { logFile }),
        })
      )
    else
      out.log(
        `Started ${route.harness} (${route.model || 'its default'}) as ${id}, pid ${launched.pid}.${attached ? ` Attach with: tmux attach -t ${options.sessionName}` : ` Output: ${logFile}`}`
      )
    if (!spawned || options.waitMs === undefined) return 0
    const waitMs = Math.min(options.waitMs, maxRuntimeMs ?? Infinity)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        spawned.exited,
        new Promise<null>((done) => {
          timer = setTimeout(done, waitMs, null)
        }),
      ])
      if (result) {
        const exit = (await readExitFile(runExitPath(paths.runs, id))) ?? result
        await recordOfflineExit(env.homeDir, id, exit).catch(() => undefined)
        return result.code === 0 ? 0 : 1
      }
      if (maxRuntimeMs && waitMs === maxRuntimeMs) terminateGroup(launched.pid)
      warn(`Warning: Wait timed out for ${id}.`)
      return 1
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    out.log(
      options.json
        ? JSON.stringify({ ok: false, error: message })
        : `Could not launch offline: ${message}`
    )
    return 1
  }
}
