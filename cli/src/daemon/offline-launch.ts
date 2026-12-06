import { mkdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

import { delegationRoleSchema, type CreateDelegationInput } from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import type { HostEnvironment } from '../env.js'
import {
  buildDelegatedHarnessCommand,
  forwardCodexMcpEnv,
  headlessAccessFor,
  headlessAccessWarning,
} from '../harnesses/command.js'
import { findBinary } from '../harnesses/shared.js'
import { launchHarnessId } from '../harness.js'
import { ACCOUNT_CONFIG_VARIABLES, readAccountsConfig } from './accounts.js'
import { mapResolvedLaunch, resolveLaunchTarget } from './launch-target.js'
import { buildChildEnv, OFFLINE_EXECUTION_ENV } from './child-env.js'
import { nonInteractiveGitEnv } from './git-env.js'
import {
  offlineParentHint,
  readExitFile,
  recordOfflineExit,
  saveOfflineExecution,
} from './offline-executions.js'
import {
  checkLocalProfileBeforeLaunch,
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
import { withRequestedEffort, type LaunchProfileEntry } from './profiles.js'
import { prepareIsolatedWorktree } from './worktree.js'

type LocalLaunch = {
  command: string[]
  cwd: string
  env: Record<string, string>
  injection: Record<string, string>
  profile: LaunchProfileEntry
  prompt: string
}

type Options = {
  id: string
  organizationId: string
  outage: string
  parentExecutionId: string | null
  cwd: string
  request: Omit<CreateDelegationInput, 'parentExecutionId'>
  prompt?: string
  json: boolean
  install?: boolean
  worktree?: boolean
  reportPath?: string
  maxRuntimeMs?: number
  waitMs?: number
  profiles?: Record<string, LaunchProfileEntry>
  attach?: (
    input: LocalLaunch
  ) => Promise<{ pid: number; startTime?: string | null }>
  stopAttached?: () => Promise<void>
  sessionName?: string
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
    if (request.role) delegationRoleSchema.parse(request.role)
    let cwd = resolve(options.cwd)
    if (!(await stat(cwd).catch(() => null))?.isDirectory())
      throw new Error(`Working directory does not exist: ${cwd}`)
    const accounts = await readAccountsConfig(env.homeDir)
    const localModels: Record<string, string[]> = {}
    for (const instance of Object.values(accounts.instances)) {
      const harness = launchHarnessId(instance.harness)
      if (!harness) continue
      const variable = ACCOUNT_CONFIG_VARIABLES[harness]
      const profileEnv = { ...instance.env }
      if (variable && instance.configDir && !profileEnv[variable])
        profileEnv[variable] = instance.configDir
      const models = await resolveHarnessModels(
        harness,
        instance.accountKey,
        env,
        undefined,
        profileEnv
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
    const route = mapResolvedLaunch(
      resolveLaunchTarget({
        target: request.target,
        role: request.role,
        accounts,
        localModels,
        availableHarnesses,
      }),
      request.target
    )
    for (const warning of route.warnings) warn(`Warning: ${warning}`)
    const explicit = Boolean(
      request.target?.profile ||
      request.target?.harness ||
      request.target?.model
    )
    const candidates = explicit
      ? route.candidates
      : route.candidates.filter(
          (candidate) => candidate.profile.runtime !== 't3'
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
    const profileName = quota?.chosen.name ?? route.profileName
    const selected = quota?.chosen.profile ?? route.profile
    if (quota?.warning) warn(quota.warning)
    const profile = withRequestedEffort(
      profileName,
      selected,
      request.target?.effort
    )
    const launchProfile = HARNESS_LAUNCH_PROFILES[profile.harness]
    if (!launchProfile || profile.runtime === 't3')
      throw new Error(
        `Offline launch requires a local harness. Select one with --profile or --harness.`
      )
    const profileCheck = await checkLocalProfileBeforeLaunch({
      env,
      cwd,
      profiles: { [profileName]: profile },
      target: { profile: profileName },
      checkBinary: true,
      checkAuth: true,
      headless: !options.attach,
    })
    if (!profileCheck.ok) {
      throw new Error(profileCheck.message ?? 'Profile preflight failed.')
    }
    const paths = daemonPaths(env.homeDir, process.env)
    if (options.worktree || profile.workspaceStrategy === 'worktree') {
      const prepared = await prepareIsolatedWorktree({
        repoCwd: cwd,
        executionId: id,
        homeDir: env.homeDir,
        daemonDir: paths.dir,
        env: process.env,
      })
      cwd = prepared.cwd
    }
    const searchEnv = profile.env?.PATH
      ? { ...env, pathDirs: profile.env.PATH.split(env.pathSeparator) }
      : env
    const binary = await findBinary(searchEnv, launchProfile.binaries)
    if (!binary)
      throw new Error(
        `Harness binary not found for ${profile.harness}: ${launchProfile.binaries.join(', ')}`
      )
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
      profile.env
    )
    if (child.error) throw new Error(child.error)
    // A launched harness is a new session even if the caller is Claude Code.
    for (const key of [
      'CLAUDECODE',
      'CLAUDE_CODE_ENTRYPOINT',
      'CLAUDE_CODE_SSE_PORT',
    ]) {
      if (!(key in (profile.env ?? {}))) delete child.env[key]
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
    const maxRuntimeMs = options.maxRuntimeMs ?? profile.maxRuntimeMs
    if (maxRuntimeMs && (options.attach || options.waitMs === undefined))
      warn(
        'Warning: The detached offline launch has no daemon-enforced runtime limit.'
      )
    if (options.install) {
      const result = await runWorkspaceInstall(cwd)
      if (!result.ok)
        throw new Error(result.error ?? 'Workspace install failed.')
    }
    const accessWarning = headlessAccessWarning(profile.harness)
    if (!options.attach && accessWarning) warn(accessWarning)
    let command = options.attach
      ? [binary]
      : buildDelegatedHarnessCommand(
          {
            harness: profile.harness,
            model: profile.model,
            effort: profile.effort,
            access: headlessAccessFor(profile.harness),
            taskId: id,
            briefId: request.briefId ?? '',
          },
          prompt,
          {
            args: profile.args,
            claudeConfigDir: profile.env?.CLAUDE_CONFIG_DIR,
          }
        )
    if (!options.attach) {
      command[0] = binary
      command = forwardCodexMcpEnv(command, Object.keys(injection))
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
          profile,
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
        })
    const launched = attached ?? spawned!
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
            harness: profile.harness,
            model: profile.model,
            ...(profile.effort ? { effort: profile.effort } : {}),
          },
        },
        parent,
        harness: profile.harness,
        model: profile.model,
        effort: profile.effort ?? null,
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
        `Started ${profile.harness} (${profile.model}) as ${id}, pid ${launched.pid}.${attached ? ` Attach with: tmux attach -t ${options.sessionName}` : ` Output: ${logFile}`}`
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
