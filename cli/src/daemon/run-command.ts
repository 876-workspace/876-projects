import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import {
  DELEGATION_START_TIMEOUT_MS,
  daemonPaths,
  ensureDaemon,
  formatLaunchRoute,
} from '@876/projects/agent-daemon'
import type { DaemonClient } from '@876/projects/agent-daemon'
import {
  formatNativeRef,
  PARENT_SESSION_ENV,
  parseParentSession,
  processStartTime,
} from '@876/projects/agent-lineage'
import {
  HARNESS_LAUNCH_PROFILES,
  type HarnessLaunchProfile,
} from '@876/projects/ai-catalog/seed'
import {
  delegationRoleSchema,
  isProjectsApiUnavailable,
  type DelegationRole,
  type DelegationStatus,
} from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { catalogHarnessKey, type HarnessId } from '../harness.js'
import { forwardCodexMcpEnv } from '../harnesses/command.js'
import {
  CHILD_SCOPED_VARS,
  MANAGED_TELEMETRY_VARS,
  STRIPPED_ORCHESTRATOR_VARS,
  buildChildEnv,
} from './child-env.js'
import { resolveCallingExecutionId } from './commands.js'
import {
  buildWorkerPreamble,
  resolveDelegationApi,
  resolveLaunchCapabilities,
  type DelegationApi,
} from './delegations.js'
import { daemonEntryOf } from './hook.js'
import { machineId } from './machine.js'
import { describeApiError } from '../api-error.js'
import { claimContext, claimRefusalLine } from '../claim-context.js'
import { launchOffline } from './offline-launch.js'
import {
  newOfflineExecutionId,
  probeDelegationOutage,
  projectsRequestDeadline,
} from './offline-executions.js'
import { isValidModelToken } from '../model-token.js'
import { readProjectManifest } from '../project-manifest.js'
import {
  checkLocalProfileBeforeLaunch,
  checkProfileMcpTools,
} from './preflight.js'
import {
  ProfileResolutionError,
  readProfilesConfig,
  withRequestedEffort,
  type LaunchProfileEntry,
} from './profiles.js'
import { resolveRunTitle } from './run-title.js'
import { createUsageDependencies, runUsageStep } from './usage-preflight.js'
import { prepareIsolatedWorktree } from './worktree.js'

const execFileAsync = promisify(execFile)

export const RUN_USAGE =
  'Usage: eight76 run <profile>|--harness <h> --model <m> --name <name> [--title <text>] [--cwd <dir>] [--worktree] [--brief <id>] [--issue <key>] [--role <role>] [--grant <cap,cap>] [--allow-open-decisions] [--join] [--report <path>] [--parent <id>] [--max-runtime <ms>] [--attach] [--json] -- [prompt args]'

export type RunArgs = {
  profile?: string
  harness?: string
  model?: string
  effort?: string
  name: string
  title?: string
  cwd: string
  worktree?: boolean
  brief?: string
  issue?: string
  role?: DelegationRole
  grants?: string[]
  allowOpenDecisions?: boolean
  /** Share an Issue another Run has claimed. */
  join?: boolean
  report?: string
  parent?: string
  maxRuntimeMs?: number
  attach: boolean
  json: boolean
  prompt: string
  /** Launch warnings added while resolving the parent; shown in text and --json output. */
  warnings?: string[]
}

export type TapProvenance = 'stream' | 'transcript' | 'process'

const TRANSCRIPT_HARNESSES = new Set<string>(['claude', 'codex'])

const HEADLESS_COMMAND_TOKENS = new Set([
  '-p',
  '--print',
  'exec',
  'run',
  '--headless',
  '--no-interactive',
])

const VALUE_FLAGS = [
  '--harness',
  '--model',
  '--effort',
  '--name',
  '--title',
  '--cwd',
  '--brief',
  '--issue',
  '--role',
  '--grant',
  '--report',
  '--parent',
  '--max-runtime',
  '--profile',
] as const

/** Parses `run` arguments; returns the message to print when they are unusable. */
export function parseRunArgs(
  argv: string[],
  cwd: string
): RunArgs | { error: string } {
  const split = argv.indexOf('--')
  const flags = split < 0 ? argv : argv.slice(0, split)
  const prompt = (split < 0 ? [] : argv.slice(split + 1)).join(' ').trim()
  const attach = flags.includes('--attach')
  const json = flags.includes('--json')
  const allowOpenDecisions = flags.includes('--allow-open-decisions')
  const worktree = flags.includes('--worktree')
  const join = flags.includes('--join')
  const values: Record<string, string> = {}
  const positional: string[] = []
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index]!
    if (
      flag === '--json' ||
      flag === '--attach' ||
      flag === '--allow-open-decisions' ||
      flag === '--join' ||
      flag === '--worktree'
    )
      continue
    if ((VALUE_FLAGS as readonly string[]).includes(flag)) {
      const value = flags[++index]
      if (!value || value.startsWith('--'))
        return { error: `${flag} needs a value.` }
      values[flag] = value
    } else if (flag.startsWith('--'))
      return { error: `Unknown option ${flag}.` }
    else positional.push(flag)
  }
  const profile = positional[0] ?? values['--profile']
  if (positional.length > 1)
    return { error: `Unexpected argument ${positional[1]}.` }
  if (!values['--name']?.trim()) return { error: '--name is required.' }
  if (!profile && !(values['--harness'] && values['--model']))
    return { error: 'Name a profile, or pass --harness and --model.' }
  if (profile && (values['--harness'] || values['--model']))
    return { error: 'Use a profile, or --harness with --model, not both.' }
  if (!attach && !values['--brief'] && !prompt)
    return { error: 'Pass --brief <id> or the prompt after --.' }
  const maxRuntime = values['--max-runtime']
  if (maxRuntime && !/^\d+$/.test(maxRuntime))
    return { error: '--max-runtime takes milliseconds.' }
  const role = delegationRoleSchema.optional().safeParse(values['--role'])
  if (!role.success) return { error: 'Invalid --role.' }
  const grants = values['--grant']
    ?.split(',')
    .map((capability) => capability.trim())
  if (grants?.some((capability) => !capability))
    return { error: '--grant needs a comma-separated list of capabilities.' }
  if (
    values['--model'] !== undefined &&
    !isValidModelToken(values['--model'])
  ) {
    return {
      error:
        'Invalid --model: model must be a single non-empty value and must not start with "-".',
    }
  }
  return {
    ...(profile ? { profile } : {}),
    ...(values['--harness'] ? { harness: values['--harness'] } : {}),
    ...(values['--model'] ? { model: values['--model'] } : {}),
    ...(values['--effort'] ? { effort: values['--effort'] } : {}),
    name: values['--name'],
    ...(values['--title']?.trim() ? { title: values['--title'].trim() } : {}),
    cwd: resolve(cwd, values['--cwd'] ?? '.'),
    ...(worktree ? { worktree: true } : {}),
    ...(values['--brief'] ? { brief: values['--brief'] } : {}),
    ...(values['--issue']?.trim() ? { issue: values['--issue'].trim() } : {}),
    ...(role.data ? { role: role.data } : {}),
    ...(grants ? { grants } : {}),
    ...(allowOpenDecisions ? { allowOpenDecisions: true } : {}),
    ...(join ? { join: true } : {}),
    ...(values['--report'] ? { report: values['--report'] } : {}),
    ...(values['--parent'] ? { parent: values['--parent'] } : {}),
    ...(maxRuntime ? { maxRuntimeMs: Number(maxRuntime) } : {}),
    attach,
    json,
    prompt,
  }
}

export type TmuxLaunchInput = {
  name: string
  cwd: string
  command: string[]
  env: Record<string, string>
  setEnv: Record<string, string>
  unsetEnv: string[]
}

export type RunDeps = {
  api?: DelegationApi | null
  /** The calling Execution when none is passed: the environment, then the ancestor harness. */
  parentExecutionId?: () => Promise<string | undefined>
  client?: () => Promise<Pick<DaemonClient, 'call'> | null>
  cwd?: string
  profiles?: Record<string, LaunchProfileEntry>
  startTmux?: (
    input: TmuxLaunchInput
  ) => Promise<{ pid: number; startTime?: string | null }>
  killTmux?: (name: string) => Promise<void>
  startTime?: (pid: number) => Promise<string | null>
  machineId?: (homeDir: string) => Promise<string>
  sessionId?: () => string
  preflight?: (
    profile: LaunchProfileEntry,
    profileName: string
  ) => Promise<{ ok: boolean; message?: string }>
}

export type InteractiveCommandInput = {
  harness: HarnessId
  model?: string
  effort?: string
  access?: 'standard' | 'trusted'
  extraArgs?: string[]
  prompt?: string
  sessionId?: string
  forwardEnvNames?: readonly string[]
}

function isKnownHarness(harness: string | undefined): harness is HarnessId {
  return Boolean(harness && Object.hasOwn(HARNESS_LAUNCH_PROFILES, harness))
}

/** Resolves the operator-facing tap provenance string for `eight76 run`. */
export function resolveTapProvenance(
  harness: string | undefined,
  attach: boolean
): TapProvenance {
  if (attach) {
    return harness && TRANSCRIPT_HARNESSES.has(harness)
      ? 'transcript'
      : 'process'
  }
  if (isKnownHarness(harness)) {
    const mode = HARNESS_LAUNCH_PROFILES[harness].tap.mode
    if (mode === 'stream') return 'stream'
  }
  return 'process'
}

function hasFlagOption(
  args: readonly string[] | undefined,
  flag: string
): boolean {
  if (!args?.length) return false
  return args.some((arg) => arg === flag || arg.startsWith(`${flag}=`))
}

function stripTapAndHeadlessArgs(
  args: readonly string[] | undefined,
  profile: HarnessLaunchProfile
): string[] {
  if (!args?.length) return []
  const blocked = new Set([...profile.tap.flags, ...HEADLESS_COMMAND_TOKENS])
  const kept: string[] = []
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!
    if (arg === '--output-format') {
      index++
      continue
    }
    if (arg.startsWith('--output-format=')) continue
    if (blocked.has(arg)) continue
    kept.push(arg)
  }
  return kept
}

/**
 * Builds the interactive argv for `--attach`: keeps model, effort, access, and
 * MCP env forwarding while omitting headless subcommands (`-p`/`exec`/`run`)
 * and stream flags so the harness runs interactively in tmux.
 */
export function buildInteractiveHarnessCommand(
  input: InteractiveCommandInput
): string[] {
  const profile = HARNESS_LAUNCH_PROFILES[input.harness]
  const interactiveSubcommands = profile.command.filter(
    (token) => !HEADLESS_COMMAND_TOKENS.has(token)
  )
  const options: string[] = []
  if (input.model && profile.modelFlags[0]) {
    const trimmedModel = input.model.trim()
    if (!isValidModelToken(trimmedModel)) {
      throw new Error(`Invalid model "${input.model}" for ${input.harness}`)
    }
    options.push(profile.modelFlags[0], trimmedModel)
  }
  if (input.effort) {
    if (profile.effortFlags[0])
      options.push(profile.effortFlags[0], input.effort)
    else if (profile.configEffortFlags[0]) {
      options.push(
        profile.configEffortFlags[0],
        `model_reasoning_effort=${JSON.stringify(input.effort)}`
      )
    } else if (input.harness === 'opencode') {
      options.push('--variant', input.effort)
    }
  }
  if (input.access === 'trusted') options.push(...profile.fullAccessFlags)
  const extraArgs = stripTapAndHeadlessArgs(input.extraArgs, profile)
  if (
    input.sessionId &&
    profile.tap.sessionIdFlag &&
    !hasFlagOption(extraArgs, profile.tap.sessionIdFlag)
  ) {
    options.push(profile.tap.sessionIdFlag, input.sessionId)
  }
  options.push(...extraArgs)
  const baseCommand = [
    profile.binaries[0]!,
    ...interactiveSubcommands,
    ...options,
  ]
  const forwarded = input.forwardEnvNames?.length
    ? forwardCodexMcpEnv(baseCommand, input.forwardEnvNames)
    : baseCommand
  const trimmedPrompt = input.prompt?.trim()
  if (!trimmedPrompt) return forwarded
  if (
    profile.prompt.kind === 'flag' &&
    (profile.prompt.flags.includes('--prompt-interactive') ||
      profile.prompt.flags.includes('-i'))
  ) {
    return [...forwarded, '-i', trimmedPrompt]
  }
  return [...forwarded, trimmedPrompt]
}

/**
 * Builds `tmux new-session` arguments. Passes new/injected variables with `-e`
 * so credentials stay off the pane command line, and unsets stripped parent
 * variables inside `env` in case an existing tmux server inherited them.
 */
export function buildTmuxSessionArgs(
  input: Pick<
    TmuxLaunchInput,
    'name' | 'cwd' | 'command' | 'setEnv' | 'unsetEnv'
  >
): string[] {
  const args = [
    'new-session',
    '-d',
    '-P',
    '-F',
    '#{pane_pid}',
    '-s',
    input.name,
    '-c',
    input.cwd,
  ]
  for (const [key, value] of Object.entries(input.setEnv)) {
    args.push('-e', `${key}=${value}`)
  }
  args.push('--', 'env')
  for (const key of input.unsetEnv) {
    args.push('-u', key)
  }
  args.push(...input.command)
  return args
}

async function startTmuxSession(
  input: TmuxLaunchInput
): Promise<{ pid: number; startTime?: string | null }> {
  const tmuxArgs = buildTmuxSessionArgs(input)
  try {
    const { stdout } = await execFileAsync('tmux', tmuxArgs, {
      cwd: input.cwd,
      env: input.env,
    })
    const pid = Number.parseInt(stdout.trim(), 10)
    if (!Number.isInteger(pid) || pid <= 0) {
      throw new Error(
        `tmux did not return a valid pane pid (got ${JSON.stringify(stdout.trim())}).`
      )
    }
    return { pid }
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string }
    if (err.code === 'ENOENT') {
      throw new Error(
        'tmux is required for --attach; install tmux or run without --attach.'
      )
    }
    const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : ''
    throw new Error(stderr || err.message || String(error))
  }
}

async function loadProfiles(
  env: HostEnvironment,
  deps: RunDeps
): Promise<Record<string, LaunchProfileEntry>> {
  if (deps.profiles) return deps.profiles
  return (await readProfilesConfig(env)).profiles
}

type ResolvedAttachTarget = {
  profileName: string
  harness: HarnessId
  profile: LaunchProfileEntry
  quotaWarning?: string
}

async function resolveAttachTarget(
  env: HostEnvironment,
  args: RunArgs,
  deps: RunDeps
): Promise<ResolvedAttachTarget | { error: string }> {
  const profiles = await loadProfiles(env, deps)
  if (args.profile) {
    const entry = profiles[args.profile]
    if (!entry) {
      return {
        error: `No launch profile named "${args.profile}" on this machine. Add one with eight76 profiles add.`,
      }
    }
    if (entry.runtime === 't3') {
      return {
        error: `Profile "${args.profile}" uses runtime "t3" and does not support --attach.`,
      }
    }
    if (!isKnownHarness(entry.harness)) {
      return { error: `Unsupported harness "${entry.harness}".` }
    }
    try {
      return {
        profileName: args.profile,
        harness: entry.harness,
        profile: withRequestedEffort(args.profile, entry, args.effort),
      }
    } catch (error) {
      if (error instanceof ProfileResolutionError)
        return { error: error.message }
      throw error
    }
  }
  const harness = args.harness!
  if (!isKnownHarness(harness)) {
    return { error: `Unsupported harness "${harness}".` }
  }
  return {
    profileName: harness,
    harness,
    profile: {
      harness,
      model: args.model!,
      ...(args.effort ? { effort: args.effort } : {}),
      access: 'standard',
    },
  }
}

async function resolveRunHarness(
  env: HostEnvironment,
  args: RunArgs,
  created: Partial<DelegationStatus>,
  startedProfile: string,
  deps: RunDeps
): Promise<string | undefined> {
  if (args.harness) return args.harness
  if (created.harness) return created.harness
  const profiles = await loadProfiles(env, deps)
  const fromStarted = profiles[startedProfile]?.harness
  if (fromStarted) return fromStarted
  const fromArgProfile = args.profile
    ? profiles[args.profile]?.harness
    : undefined
  if (fromArgProfile) return fromArgProfile
  if (isKnownHarness(startedProfile)) return startedProfile
  if (isKnownHarness(args.profile)) return args.profile
  return undefined
}

async function resolveAttachPrompt(
  args: RunArgs,
  api: DelegationApi,
  briefId: string | undefined,
  effectiveCwd: string,
  includeBriefBody: boolean
): Promise<string | undefined> {
  if (args.prompt) return args.prompt
  if (!briefId) return undefined
  const briefRes = await api.projects?.delivery?.briefs
    ?.retrieve?.(api.organizationId, briefId)
    .catch(() => null)
  const brief = briefRes?.data
  if (!brief) {
    return `Work on Brief ${briefId} in ${effectiveCwd}.${args.report ? ` Write your report to ${args.report}.` : ''}`
  }
  const preamble = buildWorkerPreamble({
    brief: {
      id: brief.id,
      key: brief.key,
      title: brief.title,
      objective: brief.objective,
      scopePaths: brief.scopePaths,
      forbiddenPaths: brief.forbiddenPaths,
      bodyMarkdown: brief.bodyMarkdown,
    },
    cwd: effectiveCwd,
    includeBriefBody,
  })
  return args.report
    ? `${preamble}\nWrite your report to ${args.report}.`
    : preamble
}

async function resolveMachineIdentifier(
  homeDir: string,
  deps: RunDeps
): Promise<string | null> {
  if (deps.machineId) {
    return deps.machineId(homeDir).catch(() => null)
  }
  const homeExists = await stat(homeDir).then(
    () => true,
    () => false
  )
  if (!homeExists) return null
  return machineId(homeDir).catch(() => null)
}

async function killTmuxSession(name: string): Promise<void> {
  await execFileAsync('tmux', ['kill-session', '-t', name]).catch(
    () => undefined
  )
}

async function markAttachFailed(
  api: DelegationApi,
  executionId: string,
  parentExecutionId: string,
  detail: string
): Promise<void> {
  await api.projects?.delivery?.delegation
    ?.runtimeUpdate?.(api.organizationId, executionId, {
      parentExecutionId,
      status: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'crashed',
      endDetail: detail.slice(0, 300),
    })
    .catch(() => undefined)
}

async function cleanupAttachedStart(
  sessionName: string,
  api: DelegationApi,
  executionId: string,
  parentExecutionId: string,
  detail: string,
  deps: RunDeps
): Promise<void> {
  if (deps.killTmux) {
    await deps.killTmux(sessionName).catch(() => undefined)
  } else if (!deps.startTmux) {
    await killTmuxSession(sessionName)
  }
  await markAttachFailed(api, executionId, parentExecutionId, detail)
}

function logError(
  out: { log(message: string): void },
  json: boolean,
  executionId: string | undefined,
  message: string
): void {
  out.log(
    json
      ? JSON.stringify({
          ok: false,
          ...(executionId ? { executionId } : {}),
          error: message,
        })
      : message
  )
}

async function runDelegated(
  env: HostEnvironment,
  out: { log(message: string): void },
  args: RunArgs,
  created: Partial<DelegationStatus> & { executionId: string },
  client: Pick<DaemonClient, 'call'>,
  deps: RunDeps,
  capabilities?: string[]
): Promise<number> {
  const executionId = created.executionId
  let started
  try {
    started = await client.call(
      'delegation.start',
      {
        executionId,
        cwd: args.cwd,
        ...(args.worktree ? { worktree: true } : {}),
        ...(args.report ? { reportPath: args.report } : {}),
        ...(args.maxRuntimeMs ? { maxRuntimeMs: args.maxRuntimeMs } : {}),
        ...(args.grants ? { grants: args.grants } : {}),
        ...(capabilities ? { capabilities } : {}),
      },
      DELEGATION_START_TIMEOUT_MS
    )
  } catch (error) {
    out.log(
      `Could not start ${args.name}: ${error instanceof Error ? error.message : String(error)}`
    )
    return 1
  }
  if (!started.ok) {
    logError(out, args.json, executionId, started.error)
    return 1
  }
  const harness = await resolveRunHarness(
    env,
    args,
    created,
    started.profile,
    deps
  )
  const tap = resolveTapProvenance(harness, false)
  if (args.json) {
    out.log(
      JSON.stringify({
        ok: true,
        executionId,
        state: started.state,
        tap,
        ...(started.warnings?.length || args.warnings?.length
          ? {
              warnings: [...(args.warnings ?? []), ...(started.warnings ?? [])],
            }
          : {}),
      })
    )
    return 0
  }
  if (started.warnings?.length) {
    for (const warning of started.warnings) {
      out.log(warning)
    }
  }
  out.log(
    `${args.name}: ${started.state === 'running' ? 'started' : 'queued'} as ${executionId} on profile ${started.profile}${startedRoute(started)}. You will get a notice when it ends${args.report ? ' and when its report is ready' : ''}.`
  )
  out.log(`tap: ${tap}`)
  return 0
}

/** ` (harness, model, effort)` as the daemon launched it, or nothing when it did not say. */
function startedRoute(started: {
  harness?: string
  model?: string
  effort?: string
}): string {
  const route = formatLaunchRoute(started)
  return started.harness ? ` (${route})` : ''
}

async function runAttached(
  env: HostEnvironment,
  out: { log(message: string): void },
  args: RunArgs,
  api: DelegationApi,
  parentExecutionId: string,
  target: ResolvedAttachTarget,
  created: Partial<DelegationStatus> & { executionId: string },
  client: Pick<DaemonClient, 'call'>,
  deps: RunDeps,
  capabilities?: string[]
): Promise<number> {
  const executionId = created.executionId
  const briefId = created.briefId ?? args.brief
  let token: string | undefined
  if (api.launch?.issueDelegationToken) {
    try {
      const issued = await api.launch.issueDelegationToken(executionId, {
        ttlSeconds: 3600,
        createdByExecutionId: parentExecutionId,
        ...(args.grants ? { additionalCapabilities: args.grants } : {}),
        ...(capabilities ? { capabilities } : {}),
      })
      if (issued.error || !issued.data) {
        const message = `Could not issue delegation token for ${args.name}: ${issued.error || 'unknown error'}`
        await markAttachFailed(api, executionId, parentExecutionId, message)
        logError(out, args.json, executionId, message)
        return 1
      }
      token = issued.data.token
    } catch (error) {
      const message = `Could not issue delegation token for ${args.name}: ${error instanceof Error ? error.message : String(error)}`
      await markAttachFailed(api, executionId, parentExecutionId, message)
      logError(out, args.json, executionId, message)
      return 1
    }
  }
  let effectiveCwd = args.cwd
  if (args.worktree || target.profile.workspaceStrategy === 'worktree') {
    try {
      const prepared = await prepareIsolatedWorktree({
        repoCwd: args.cwd,
        executionId,
        homeDir: env.homeDir,
        daemonDir: daemonPaths(env.homeDir, process.env).dir,
        env: process.env,
      })
      effectiveCwd = prepared.cwd
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await markAttachFailed(api, executionId, parentExecutionId, message)
      logError(out, args.json, executionId, message)
      return 1
    }
  }
  const liveCapture = process.env.PROJECTS_LIVE_CAPTURE
  const apiBaseUrl = api.baseUrl ?? process.env.PROJECTS_API_URL
  const hasCustomHome = Boolean(
    target.profile.env?.HOME &&
    resolve(target.profile.env.HOME) !== resolve(env.homeDir)
  )
  const injection: Record<string, string> = {
    PROJECTS_EXECUTION_ID: executionId,
    PROJECTS_PARENT_SESSION: parentExecutionId,
    PROJECTS_LAUNCHED_BY: 'eight76',
    PROJECTS_ORGANIZATION_ID: api.organizationId,
    ...(apiBaseUrl ? { PROJECTS_API_URL: apiBaseUrl } : {}),
    ...(created.runId ? { PROJECTS_RUN_ID: created.runId } : {}),
    ...(briefId ? { PROJECTS_BRIEF_ID: briefId } : {}),
    ...(token ? { PROJECTS_DELEGATION_TOKEN: token } : {}),
    ...(liveCapture ? { PROJECTS_LIVE_CAPTURE: liveCapture } : {}),
    ...(hasCustomHome && !target.profile.env?.PROJECTS_DAEMON_DIR
      ? { PROJECTS_DAEMON_DIR: daemonPaths(env.homeDir, process.env).dir }
      : {}),
  }
  const childEnv = buildChildEnv(
    process.env,
    injection,
    target.profile.env ?? {}
  )
  if (childEnv.error) {
    await markAttachFailed(api, executionId, parentExecutionId, childEnv.error)
    logError(out, args.json, executionId, childEnv.error)
    return 1
  }
  const mcpTools = await checkProfileMcpTools(target.profile, effectiveCwd, env)
  if (mcpTools.warning && !args.json) {
    out.log(mcpTools.warning)
  }
  const sessionUuid =
    target.harness === 'claude' ? (deps.sessionId ?? randomUUID)() : undefined
  const initialPrompt = await resolveAttachPrompt(
    args,
    api,
    briefId,
    effectiveCwd,
    mcpTools.status === 'missing' || mcpTools.status === 'broken'
  )
  const command = buildInteractiveHarnessCommand({
    harness: target.harness,
    model: target.profile.model,
    effort: target.profile.effort,
    access: target.profile.access,
    extraArgs: target.profile.args,
    prompt: initialPrompt,
    sessionId: sessionUuid,
    forwardEnvNames: Object.keys(injection),
  })
  const setEnv: Record<string, string> = {
    ...(childEnv.env.PATH ? { PATH: childEnv.env.PATH } : {}),
    ...(target.profile.env ?? {}),
    ...injection,
  }
  // Strip host nesting vars unless explicitly requested by the profile so tmux
  // panes do not refuse to start inside an enclosing harness session.
  const hostNestingVars = [
    'CLAUDECODE',
    'CLAUDE_CODE_ENTRYPOINT',
    'CLAUDE_CODE_SSE_PORT',
  ] as const
  for (const key of hostNestingVars) {
    if (!(key in (target.profile.env ?? {}))) {
      delete childEnv.env[key]
    }
  }
  const stripped = new Set([
    ...STRIPPED_ORCHESTRATOR_VARS,
    ...CHILD_SCOPED_VARS,
    ...MANAGED_TELEMETRY_VARS,
    ...hostNestingVars,
  ])
  const unsetEnv = [...stripped].filter(
    (key) => childEnv.env[key] === undefined
  )

  let launched: { pid: number; startTime?: string | null }
  try {
    launched = await (deps.startTmux ?? startTmuxSession)({
      name: args.name,
      cwd: effectiveCwd,
      command,
      env: childEnv.env,
      setEnv,
      unsetEnv,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await markAttachFailed(api, executionId, parentExecutionId, message)
    logError(out, args.json, executionId, message)
    return 1
  }

  const startTime =
    launched.startTime !== undefined
      ? launched.startTime
      : await (deps.startTime ?? processStartTime)(launched.pid)
  if (!startTime) {
    const message = `Attached process ${launched.pid} for ${args.name} exited before registration.`
    await cleanupAttachedStart(
      args.name,
      api,
      executionId,
      parentExecutionId,
      message,
      deps
    )
    logError(out, args.json, executionId, message)
    return 1
  }
  const resolvedMachineId = await resolveMachineIdentifier(env.homeDir, deps)
  const account =
    childEnv.env.CLAUDE_CONFIG_DIR ??
    childEnv.env.CODEX_HOME ??
    target.profile.env?.HOME ??
    null
  const tap = resolveTapProvenance(target.harness, true)

  await api.projects?.delivery?.delegation
    ?.runtimeUpdate?.(api.organizationId, executionId, {
      parentExecutionId,
      status: 'running',
      runtimeStatus: 'running',
      pid: launched.pid,
      pidStartTime: startTime,
      ...(account ? { account } : {}),
      harness: catalogHarnessKey(target.harness),
      model: target.profile.model,
      ...(resolvedMachineId ? { machineId: resolvedMachineId } : {}),
      metadata: {
        tmuxSession: args.name,
        attach: true,
        tap,
      },
    })
    .catch(() => undefined)

  try {
    await client.call('watch.register', {
      pid: launched.pid,
      startTime,
      executionId,
      parentExecutionId,
      nativeRef: sessionUuid ? `claude-code:${sessionUuid}` : '',
      cwd: effectiveCwd,
      ...(briefId ? { briefId } : {}),
    })
  } catch (error) {
    const message = `Could not register ${args.name} with local daemon: ${error instanceof Error ? error.message : String(error)}`
    await cleanupAttachedStart(
      args.name,
      api,
      executionId,
      parentExecutionId,
      message,
      deps
    )
    logError(out, args.json, executionId, message)
    return 1
  }

  if (args.json) {
    out.log(
      JSON.stringify({
        ok: true,
        executionId,
        state: 'running',
        session: args.name,
        pid: launched.pid,
        tap,
        ...(target.quotaWarning || args.warnings?.length
          ? {
              warnings: [
                ...(args.warnings ?? []),
                ...(target.quotaWarning ? [target.quotaWarning] : []),
              ],
            }
          : {}),
      })
    )
    return 0
  }
  out.log(
    `${args.name}: started in tmux session ${args.name} as ${executionId} on profile ${target.profileName}. Attach with: tmux attach -t ${args.name}`
  )
  out.log(`tap: ${tap}`)
  return 0
}

export async function createParentOrchestratorExecution(
  api: DelegationApi,
  args: Pick<RunArgs, 'brief' | 'issue' | 'cwd' | 'name'>,
  title: string | undefined,
  callerNativeRef?: string
): Promise<{ executionId: string | null } | { outage: string }> {
  const startSession = api.projects?.agentSessions?.start
  if (typeof startSession !== 'function') return { executionId: null }

  let projectId: string | undefined
  let projectKey: string | undefined
  let issueKey: string | undefined
  let briefTitle: string | undefined

  if (args.brief && api.projects?.delivery?.briefs?.retrieve) {
    const briefRes = await api.projects.delivery.briefs
      .retrieve(api.organizationId, args.brief, projectsRequestDeadline())
      .catch(() => null)
    if (briefRes?.error && isProjectsApiUnavailable(briefRes.error)) {
      return { outage: briefRes.error.message }
    }
    briefTitle = briefRes?.data?.title
    const runId = briefRes?.data?.runId
    if (runId && api.projects?.delivery?.runs?.retrieve) {
      const runRes = await api.projects.delivery.runs
        .retrieve(api.organizationId, runId, projectsRequestDeadline())
        .catch(() => null)
      if (runRes?.error && isProjectsApiUnavailable(runRes.error)) {
        return { outage: runRes.error.message }
      }
      if (runRes?.data) {
        projectId = runRes.data.projectId
        issueKey = runRes.data.issueId
      }
    }
  }

  if (!issueKey && args.issue) {
    issueKey = args.issue
  }

  if (!projectId && !issueKey) {
    const manifest = readProjectManifest(args.cwd)
    if (manifest.status === 'ok') {
      projectKey = manifest.manifest.project
    }
  }

  if (!projectId && !projectKey && !issueKey && !callerNativeRef)
    return { executionId: null }

  // With the caller's harness ref, the API returns the caller's open session
  // for that ref (or opens it bound to the ref, which its hooks then adopt),
  // so the worker lands under the real orchestrator, never a ghost parent.
  const started = await startSession(
    api.organizationId,
    {
      title: (title ?? briefTitle ?? args.name).slice(0, 200),
      stage: 'implementing',
      ...(projectId ? { projectId } : {}),
      ...(!projectId && projectKey ? { projectKey } : {}),
      ...(issueKey ? { issueKey } : {}),
      ...(callerNativeRef ? { nativeRef: callerNativeRef } : {}),
      identity: {
        role: 'orchestrator',
        source: callerNativeRef ? 'observed' : 'reported',
        ...(callerNativeRef
          ? { harness: callerNativeRef.slice(0, callerNativeRef.indexOf(':')) }
          : {}),
      },
    },
    projectsRequestDeadline()
  ).catch(() => null)
  if (!started) return { executionId: null }
  if (started.error) {
    if (isProjectsApiUnavailable(started.error)) {
      return { outage: started.error.message }
    }
    return { executionId: null }
  }
  return { executionId: started.data.session.id }
}

/**
 * `eight76 run`: creates the Execution for a worker and hands it to the local
 * daemon, which runs preflight, spawns it in its own process group, records
 * the process on the Execution's binding and tells the parent when it ends.
 * With `--attach`, launches interactively inside a tmux session and watches
 * the session so transcript tailers can attach.
 */
export async function commandRun(
  env: HostEnvironment,
  out: { log(message: string): void },
  argv: string[],
  deps: RunDeps = {}
): Promise<number> {
  const args = parseRunArgs(argv, deps.cwd ?? process.cwd())
  if ('error' in args) {
    out.log(args.error)
    out.log(RUN_USAGE)
    return 2
  }
  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  let parentExecutionId =
    args.parent ??
    (await (
      deps.parentExecutionId ?? (() => resolveCallingExecutionId(env.homeDir))
    )()) ??
    null
  const target = {
    ...(args.profile
      ? { profile: args.profile }
      : { harness: args.harness!, model: args.model! }),
    ...(args.effort ? { effort: args.effort } : {}),
  }
  // `--name` is the tmux/internal name; the title people read comes from the
  // Brief, `--title` or the heading of the file the prompt names.
  const title = await resolveRunTitle(args)
  const request = {
    ...(title ? { title } : {}),
    ...(args.issue ? { issue: args.issue } : {}),
    ...(args.brief
      ? { briefId: args.brief }
      : { task: args.prompt || 'Interactive session' }),
    ...(args.allowOpenDecisions ? { allowOpenDecisions: true } : {}),
    ...(args.role ? { role: args.role } : {}),
    target,
  }
  const id = newOfflineExecutionId()
  const offline = async (outage: string) => {
    if (
      args.grants ||
      args.role === 'orchestrator' ||
      process.env.PROJECTS_DELEGATION_TOKEN
    ) {
      logError(
        out,
        args.json,
        undefined,
        `Cannot verify delegation grants while Projects is unavailable: ${outage}`
      )
      return 1
    }
    return launchOffline(env, out, {
      id,
      organizationId: api.organizationId,
      outage,
      parentExecutionId,
      cwd: args.cwd,
      worktree: args.worktree,
      request,
      prompt: args.prompt,
      json: args.json,
      reportPath: args.report,
      maxRuntimeMs: args.maxRuntimeMs,
      profiles: deps.profiles,
      ...(args.attach
        ? {
            sessionName: args.name,
            attach: async ({
              command,
              cwd,
              env,
              injection,
              profile,
              prompt,
            }) => {
              const interactive = buildInteractiveHarnessCommand({
                harness: profile.harness,
                model: profile.model,
                effort: profile.effort,
                access: profile.access,
                extraArgs: profile.args,
                prompt,
                forwardEnvNames: Object.keys(injection),
              })
              // Resolve the first executable without changing the Codex forwarding flags.
              interactive[0] = command[0]!
              return (deps.startTmux ?? startTmuxSession)({
                name: args.name,
                cwd,
                command: interactive,
                env,
                setEnv: { ...profile.env, ...injection },
                unsetEnv: [
                  ...CHILD_SCOPED_VARS,
                  ...STRIPPED_ORCHESTRATOR_VARS,
                  ...MANAGED_TELEMETRY_VARS,
                  'CLAUDECODE',
                  'CLAUDE_CODE_ENTRYPOINT',
                  'CLAUDE_CODE_SSE_PORT',
                ].filter((key) => env[key] === undefined),
              })
            },
            stopAttached: () => (deps.killTmux ?? killTmuxSession)(args.name),
          }
        : {}),
    })
  }
  if (!parentExecutionId) {
    const caller = parseParentSession(process.env[PARENT_SESSION_ENV]?.trim())
    const callerNativeRef =
      caller && 'nativeRef' in caller
        ? formatNativeRef(caller.nativeRef)
        : undefined
    const autoParent = await createParentOrchestratorExecution(
      api,
      args,
      title,
      callerNativeRef
    )
    if ('outage' in autoParent) return offline(autoParent.outage)
    if (autoParent.executionId) {
      parentExecutionId = autoParent.executionId
      if (callerNativeRef) {
        if (!args.json)
          out.log(
            `Bound this launch to your session ${parentExecutionId} (${callerNativeRef}).`
          )
      } else {
        const warning = `Warning: no calling 876 session was found, so a new parent orchestrator session ${parentExecutionId} was created. This worker will not appear under your own session; pass --parent <executionId> or start your session (projects_session start) first.`
        args.warnings = [...(args.warnings ?? []), warning]
        if (!args.json) out.log(warning)
      }
    }
  }
  if (!parentExecutionId) {
    const outage = await probeDelegationOutage(api)
    if (outage) return offline(outage.message)
    out.log(
      'No calling execution found: pass --parent <executionId> or set PROJECTS_PARENT_EXECUTION_ID / PROJECTS_EXECUTION_ID.'
    )
    return 2
  }
  const authority = await resolveLaunchCapabilities(
    api,
    parentExecutionId,
    args.role === 'orchestrator',
    args.grants
  )
  if (authority.error) {
    logError(out, args.json, undefined, authority.error)
    return 1
  }
  let attachTarget: ResolvedAttachTarget | undefined
  if (args.attach) {
    const resolved = await resolveAttachTarget(env, args, deps)
    if ('error' in resolved) {
      out.log(resolved.error)
      return 1
    }
    attachTarget = resolved
    const quota = await runUsageStep(
      {
        candidates: [{ name: resolved.profileName, profile: resolved.profile }],
      },
      {
        ...createUsageDependencies({ host: env, machineId: 'local' }),
        now: Math.floor(Date.now() / 1000),
      }
    )
    if (quota.warning) {
      resolved.quotaWarning = quota.warning
      if (!args.json) out.log(quota.warning)
    }
    if (deps.preflight) {
      const check = await deps.preflight(resolved.profile, resolved.profileName)
      if (!check.ok) {
        out.log(check.message ?? 'Preflight failed.')
        return 1
      }
    } else {
      const profileCheck = await checkLocalProfileBeforeLaunch({
        env,
        cwd: args.cwd,
        profiles: { [resolved.profileName]: resolved.profile },
        target: { profile: resolved.profileName },
        checkBinary: !deps.startTmux && Boolean(env.pathDirs?.length),
        checkAuth: !deps.startTmux,
      })
      if (!profileCheck.ok) {
        out.log(profileCheck.message ?? 'Preflight failed.')
        return 1
      }
      if (!deps.startTmux) {
        const dirOk = await stat(args.cwd).then(
          (info) => info.isDirectory(),
          () => false
        )
        if (!dirOk) {
          out.log(`Working directory does not exist: ${args.cwd}`)
          return 1
        }
      }
    }
  } else {
    const profiles = await loadProfiles(env, deps)
    const profileCheck = await checkLocalProfileBeforeLaunch({
      env,
      cwd: args.cwd,
      profiles,
      target,
      checkBinary: !deps.client,
      checkAuth: !deps.client,
    })
    if (!profileCheck.ok) {
      out.log(profileCheck.message ?? 'Preflight failed.')
      return 1
    }
  }
  const created = await api.projects.delivery.delegations.create(
    api.organizationId,
    {
      ...request,
      parentExecutionId,
      clientRequestId: id,
      ...(args.join ? { join: true } : {}),
      ...(args.brief || args.issue
        ? await claimContext(env.homeDir, args.cwd)
        : {}),
    },
    projectsRequestDeadline()
  )
  if (created.error) {
    if (isProjectsApiUnavailable(created.error))
      return offline(created.error.message)
    logError(
      out,
      args.json,
      undefined,
      claimRefusalLine(created.error) ?? describeApiError(created.error)
    )
    return 1
  }
  const client = deps.client
    ? await deps.client()
    : await ensureDaemon({
        homeDir: env.homeDir,
        daemonEntry: daemonEntryOf(process.argv[1] ?? ''),
        env: process.env,
        startTimeoutMs: 3000,
      })
  if (!client) {
    out.log(
      `No local daemon is running (${daemonPaths(env.homeDir).socket}); nothing was started. Run eight76 daemon start.`
    )
    return 1
  }
  if (attachTarget) {
    return runAttached(
      env,
      out,
      args,
      api,
      parentExecutionId,
      attachTarget,
      created.data,
      client,
      deps,
      authority.capabilities
    )
  }
  return runDelegated(
    env,
    out,
    args,
    created.data,
    client,
    deps,
    authority.capabilities
  )
}

/** Where a delegate launch found its parent session. */
export type DelegateParentSource =
  'flag' | 'environment' | 'native-session' | 'started'

/**
 * Starts an orchestrator session for a caller that has none, on the Brief's
 * Issue or the given Issue, titled from the Brief; bound to the caller's
 * harness session when the hook exported one.
 */
export async function startCallingSession(
  api: DelegationApi,
  input: { brief?: string; issue?: string; cwd: string; title: string }
): Promise<{ executionId: string | null } | { outage: string }> {
  const caller = parseParentSession(process.env[PARENT_SESSION_ENV]?.trim())
  const callerNativeRef =
    caller && 'nativeRef' in caller
      ? formatNativeRef(caller.nativeRef)
      : undefined
  return createParentOrchestratorExecution(
    api,
    {
      brief: input.brief,
      issue: input.issue,
      cwd: input.cwd,
      name: input.title,
    },
    undefined,
    callerNativeRef
  )
}
