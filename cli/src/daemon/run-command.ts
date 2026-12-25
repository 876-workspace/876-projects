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
  harnessFromEnv,
  nativeRefFromEnv,
  PARENT_SESSION_ENV,
  parseParentSession,
  processStartTime,
} from '@876/projects/agent-lineage'
import {
  HARNESS_LAUNCH_PROFILES,
  type HarnessLaunchProfile,
} from '@876/projects/ai-catalog/seed'
import {
  agentTypeNameSchema,
  isProjectsApiUnavailable,
  type DelegationStatus,
} from '@876/projects'
import { agentTypeForBriefKind } from '@876/projects/agent-types'
import {
  builtInAgentType,
  requestedAgentType,
  launchCheckSettings,
} from './launch/agent-type.js'

import type { HostEnvironment } from '../env.js'
import { type HarnessId } from '../harness.js'
import {
  harnessCatalogKey,
  launchHarnessId,
} from '@876/projects/ai-catalog/seed'
import { findBinary } from '../harnesses/shared.js'
import { forwardCodexMcpEnv } from '../harnesses/command.js'
import {
  CHILD_SCOPED_VARS,
  MANAGED_TELEMETRY_VARS,
  STRIPPED_ORCHESTRATOR_VARS,
  buildChildEnv,
} from './child-env.js'
import { resolveCallingExecutionId } from './commands.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'
import { findIssueOrchestrators, placeLaunch } from './independent.js'
import {
  firstWords,
  formatLaunchChecks,
  launchProblems,
  refusedAnswer,
  runLaunchCheck,
} from './launch/check.js'
import { launchCheckDeps, routeCheckFrom } from './launch/check-deps.js'
import { resolveLaunchCapabilities } from './launch/access.js'
import { buildLaunchPreamble } from './launch/worker-prompt.js'
import {
  checkLaunch,
  CONFIRM_TIMEOUT_USAGE,
  DEFAULT_CONFIRM_TIMEOUT_MS,
  markLaunchFailed,
  parseConfirmTimeout,
  rightsLine,
  unconfirmedWarning,
  type ConfirmClock,
} from './launch-confirmation.js'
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
import { isValidModelToken, launchModel } from '../model-token.js'
import { readProjectManifest } from '../project-manifest.js'
import {
  checkLocalInstallBeforeLaunch,
  checkInstallMcpTools,
} from './preflight.js'
import { readAccountsConfig, readAccountsForLaunch } from './accounts.js'
import {
  LaunchTargetError,
  mapResolvedLaunch,
  resolveLaunchTarget,
  withRequestedEffort,
  type InstallRoute,
} from './launch-target.js'
import { resolveRunTitle } from './run-title.js'
import { readLegacyLaunchProfile } from './import-profiles.js'
import { resolveLaunchModel } from '../model-catalog.js'
import { createUsageDependencies, runUsageStep } from './usage-preflight.js'
import { prepareIsolatedWorktree } from './worktree.js'

const execFileAsync = promisify(execFile)

export const RUN_USAGE =
  'Usage: eight76 run --name <name> [--model <m>] [--effort <e>] [--access standard|trusted] [--harness <h>] [--account <a>] [--profile <name>] [--title <text>] [--cwd <dir>] [--worktree] [--brief <id>] [--issue <key>] [--type <type>] [--grant <cap,cap>] [--allow-open-decisions] [--join] [--report <path>] [--parent <id>] [--max-runtime <ms>] [--attach] [--no-confirm] [--confirm-timeout <duration>] [--fix] [--again] [--ignore-usage] [--dry-run] [--json] -- [prompt args]'

export type RunArgs = {
  profile?: string
  account?: string
  harness?: string
  model?: string
  effort?: string
  access?: 'standard' | 'trusted'
  name: string
  title?: string
  cwd: string
  worktree?: boolean
  brief?: string
  issue?: string
  /** The agent type name; the API resolves it. */
  type?: string
  grants?: string[]
  allowOpenDecisions?: boolean
  /** Share an Issue another Run has claimed. */
  join?: boolean
  report?: string
  parent?: string
  maxRuntimeMs?: number
  attach: boolean
  json: boolean
  /** How long to wait for the start check; 0 (`--no-confirm`) skips it. */
  confirmTimeoutMs: number
  prompt: string
  /** Launch warnings added while resolving the parent; shown in text and --json output. */
  warnings?: string[]
  /** Repair what the launch check can repair, such as a missing name. */
  fix?: boolean
  /** Check the launch and start nothing. */
  dryRun?: boolean
  /** Start another attempt on a Brief that already has a live worker. */
  again?: boolean
  /** Launch although the account's usage window is used up. */
  ignoreUsage?: boolean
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
  '--account',
  '--profile',
  '--model',
  '--effort',
  '--access',
  '--name',
  '--title',
  '--cwd',
  '--brief',
  '--issue',
  '--type',
  '--grant',
  '--report',
  '--parent',
  '--max-runtime',
  '--confirm-timeout',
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
  const checkFlags = {
    ...(flags.includes('--fix') ? { fix: true } : {}),
    ...(flags.includes('--dry-run') ? { dryRun: true } : {}),
    ...(flags.includes('--again') ? { again: true } : {}),
    ...(flags.includes('--ignore-usage') ? { ignoreUsage: true } : {}),
  }
  const values: Record<string, string> = {}
  const positional: string[] = []
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index]!
    if (
      flag === '--json' ||
      flag === '--attach' ||
      flag === '--allow-open-decisions' ||
      flag === '--join' ||
      flag === '--worktree' ||
      flag === '--no-confirm' ||
      flag === '--fix' ||
      flag === '--dry-run' ||
      flag === '--again' ||
      flag === '--ignore-usage'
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
  if (positional.length > 0)
    return { error: `Unexpected argument ${positional[0]}.` }
  if (values['--profile'] !== undefined && !values['--profile'].trim())
    return { error: '--profile needs a name.' }
  if (!attach && !values['--brief'] && !prompt)
    return { error: 'Pass --brief <id> or the prompt after --.' }
  const maxRuntime = values['--max-runtime']
  if (maxRuntime && !/^\d+$/.test(maxRuntime))
    return { error: '--max-runtime takes milliseconds.' }
  const confirmTimeout = values['--confirm-timeout']
  const confirmTimeoutMs = flags.includes('--no-confirm')
    ? 0
    : confirmTimeout === undefined
      ? DEFAULT_CONFIRM_TIMEOUT_MS
      : parseConfirmTimeout(confirmTimeout)
  if (confirmTimeoutMs === null) return { error: CONFIRM_TIMEOUT_USAGE }
  if (
    values['--access'] !== undefined &&
    values['--access'] !== 'standard' &&
    values['--access'] !== 'trusted'
  )
    return { error: '--access takes standard or trusted.' }
  const type = agentTypeNameSchema.optional().safeParse(values['--type'])
  if (!type.success) return { error: 'Invalid --type.' }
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
    ...(values['--profile'] ? { profile: values['--profile'].trim() } : {}),
    ...(values['--account'] ? { account: values['--account'] } : {}),
    ...(values['--harness'] ? { harness: values['--harness'] } : {}),
    ...(values['--model'] ? { model: values['--model'] } : {}),
    ...(values['--effort'] ? { effort: values['--effort'] } : {}),
    ...(values['--access'] ? { access: values['--access'] } : {}),
    // A missing name is one problem of the launch check, which --fix repairs.
    name: values['--name']?.trim() ?? '',
    ...(values['--title']?.trim() ? { title: values['--title'].trim() } : {}),
    cwd: resolve(cwd, values['--cwd'] ?? '.'),
    ...(worktree ? { worktree: true } : {}),
    ...(values['--brief'] ? { brief: values['--brief'] } : {}),
    ...(values['--issue']?.trim() ? { issue: values['--issue'].trim() } : {}),
    ...(type.data ? { type: type.data } : {}),
    ...(grants ? { grants } : {}),
    ...(allowOpenDecisions ? { allowOpenDecisions: true } : {}),
    ...(join ? { join: true } : {}),
    ...(values['--report'] ? { report: values['--report'] } : {}),
    ...(values['--parent'] ? { parent: values['--parent'] } : {}),
    ...(maxRuntime ? { maxRuntimeMs: Number(maxRuntime) } : {}),
    attach,
    json,
    confirmTimeoutMs,
    prompt,
    ...checkFlags,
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
  startTmux?: (
    input: TmuxLaunchInput
  ) => Promise<{ pid: number; startTime?: string | null }>
  killTmux?: (name: string) => Promise<void>
  startTime?: (pid: number) => Promise<string | null>
  machineId?: (homeDir: string) => Promise<string>
  sessionId?: () => string
  preflight?: (
    route: InstallRoute,
    routeName: string
  ) => Promise<{ ok: boolean; message?: string }>
  /** The clock of the start check. */
  confirm?: ConfirmClock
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
  launch: HarnessLaunchProfile
): string[] {
  if (!args?.length) return []
  const blocked = new Set([...launch.tap.flags, ...HEADLESS_COMMAND_TOKENS])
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
  const launch = HARNESS_LAUNCH_PROFILES[input.harness]
  const interactiveSubcommands = launch.command.filter(
    (token) => !HEADLESS_COMMAND_TOKENS.has(token)
  )
  const options: string[] = []
  if (input.model && launch.modelFlags[0]) {
    const trimmedModel = input.model.trim()
    if (!isValidModelToken(trimmedModel)) {
      throw new Error(`Invalid model "${input.model}" for ${input.harness}`)
    }
    options.push(launch.modelFlags[0], trimmedModel)
  }
  if (input.effort) {
    if (launch.effortFlags[0]) options.push(launch.effortFlags[0], input.effort)
    else if (launch.configEffortFlags[0]) {
      options.push(
        launch.configEffortFlags[0],
        `model_reasoning_effort=${JSON.stringify(input.effort)}`
      )
    } else if (input.harness === 'opencode') {
      options.push('--variant', input.effort)
    }
  }
  if (input.access === 'trusted') options.push(...launch.fullAccessFlags)
  const extraArgs = stripTapAndHeadlessArgs(input.extraArgs, launch)
  if (
    input.sessionId &&
    launch.tap.sessionIdFlag &&
    !hasFlagOption(extraArgs, launch.tap.sessionIdFlag)
  ) {
    options.push(launch.tap.sessionIdFlag, input.sessionId)
  }
  options.push(...extraArgs)
  const baseCommand = [
    launch.binaries[0]!,
    ...interactiveSubcommands,
    ...options,
  ]
  const forwarded = input.forwardEnvNames?.length
    ? forwardCodexMcpEnv(baseCommand, input.forwardEnvNames)
    : baseCommand
  const trimmedPrompt = input.prompt?.trim()
  if (!trimmedPrompt) return forwarded
  if (
    launch.prompt.kind === 'flag' &&
    (launch.prompt.flags.includes('--prompt-interactive') ||
      launch.prompt.flags.includes('-i'))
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

type ResolvedAttachTarget = {
  routeName: string
  harness: HarnessId
  route: InstallRoute
  quotaWarning?: string
}

async function resolveAttachTarget(
  env: HostEnvironment,
  args: RunArgs
): Promise<ResolvedAttachTarget | { error: string }> {
  if (!args.model || (!args.harness && !args.account))
    return {
      error: '--attach needs --model and either --harness or --account.',
    }
  try {
    const availableHarnesses = Array.isArray(env.pathDirs)
      ? (
          await Promise.all(
            Object.entries(HARNESS_LAUNCH_PROFILES).map(async ([id, config]) =>
              (await findBinary(env, config.binaries)) ? id : null
            )
          )
        ).filter((id): id is string => id !== null)
      : undefined
    const resolved = mapResolvedLaunch(
      resolveLaunchTarget({
        target: {
          model: args.model,
          harness: args.harness,
          account: args.account,
        },
        accounts: await readAccountsForLaunch(env, args.account),
        ...(availableHarnesses ? { availableHarnesses } : {}),
        homeDir: env.homeDir,
      })
    )
    if (resolved.route.runtime === 't3')
      return {
        error: `Install "${resolved.routeName}" uses runtime "t3" and does not support --attach.`,
      }
    if (!isKnownHarness(resolved.route.harness))
      return { error: `Unsupported harness "${resolved.route.harness}".` }
    return {
      routeName: resolved.routeName,
      harness: resolved.route.harness,
      route: withRequestedEffort(
        resolved.routeName,
        resolved.route,
        args.effort
      ),
    }
  } catch (error) {
    if (error instanceof LaunchTargetError) return { error: error.message }
    throw error
  }
}

async function resolveRunHarness(
  env: HostEnvironment,
  args: RunArgs,
  created: Partial<DelegationStatus>,
  started: { harness?: string; route: string }
): Promise<string | undefined> {
  if (args.harness) return args.harness
  if (created.harness) return created.harness
  if (started.harness) return started.harness
  if (args.account) {
    const accounts = await readAccountsConfig(env.homeDir).catch(() => null)
    const instance = Object.values(accounts?.instances ?? {}).find(
      (item) => item.id === args.account || item.accountKey === args.account
    )
    if (instance) return instance.harness
  }
  if (isKnownHarness(started.route)) return started.route
  return undefined
}

async function resolveAttachPrompt(
  args: RunArgs,
  api: DelegationApi,
  briefId: string | undefined,
  effectiveCwd: string,
  includeBriefBody: boolean
): Promise<string | undefined> {
  if (!briefId) return args.prompt || undefined
  const briefRes = await api.projects?.delivery?.briefs
    ?.retrieve?.(api.organizationId, briefId)
    .catch(() => null)
  const brief = briefRes?.data
  if (!brief) {
    return [
      `Work on Brief ${briefId} in ${effectiveCwd}.${args.report ? ` Write your report to ${args.report}.` : ''}`,
      ...(args.prompt
        ? ['', 'Instructions for this launch:', args.prompt]
        : []),
    ].join('\n')
  }
  const launchType = await requestedAgentType(
    api.projects,
    api.organizationId,
    args.type
  )
  const preamble = buildLaunchPreamble({
    type:
      launchType.ok && launchType.named
        ? launchType.type
        : builtInAgentType(agentTypeForBriefKind(brief.kind)),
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
    continuationNote: args.prompt,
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

async function cleanupAttachedStart(
  sessionName: string,
  api: DelegationApi,
  executionId: string,
  parentExecutionId: string | undefined,
  detail: string,
  deps: RunDeps
): Promise<void> {
  if (deps.killTmux) {
    await deps.killTmux(sessionName).catch(() => undefined)
  } else if (!deps.startTmux) {
    await killTmuxSession(sessionName)
  }
  await markLaunchFailed(api, executionId, parentExecutionId, detail)
}

/** Prints a launch whose worker ended before it got going. */
function logRefused(
  out: { log(message: string): void },
  args: RunArgs,
  executionId: string,
  reason: string
): number {
  out.log(
    args.json
      ? JSON.stringify({
          ok: false,
          executionId,
          state: 'refused',
          error: reason,
        })
      : `${args.name}: ${executionId} did not start: ${reason}`
  )
  return 1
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
  api: DelegationApi,
  /** Undefined for an independent launch. */
  parentExecutionId: string | undefined,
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
    const message = `Could not start ${args.name}: ${error instanceof Error ? error.message : String(error)}`
    // A request that timed out may still be launching: stop it before saying no.
    await client
      .call('cancel', { executionId, reason: message })
      .catch(() => undefined)
    await markLaunchFailed(api, executionId, parentExecutionId, message)
    logError(out, args.json, executionId, message)
    return 1
  }
  if (!started.ok) {
    await markLaunchFailed(api, executionId, parentExecutionId, started.error)
    logError(out, args.json, executionId, started.error)
    return 1
  }
  const check =
    started.state === 'queued'
      ? ({ status: 'skipped' } as const)
      : await checkLaunch({
          api,
          executionId,
          local: true,
          timeoutMs: args.confirmTimeoutMs,
          clock: deps.confirm,
        })
  if (check.status === 'failed')
    return logRefused(out, args, executionId, check.reason)
  if (check.status === 'unconfirmed')
    args.warnings = [
      ...(args.warnings ?? []),
      unconfirmedWarning(executionId, check.waitedMs),
    ]
  const harness = await resolveRunHarness(env, args, created, started)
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
  for (const warning of started.warnings ?? []) out.log(warning)
  if (check.status === 'unconfirmed')
    out.log(unconfirmedWarning(executionId, check.waitedMs))
  out.log(
    `${args.name}: ${started.state === 'running' ? 'started' : 'queued'} as ${executionId} on route ${started.route}${startedRoute(started)}. You will get a notice when it ends${args.report ? ' and when its report is ready' : ''}.`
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
  /** Undefined for an independent launch. */
  parentExecutionId: string | undefined,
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
        await markLaunchFailed(api, executionId, parentExecutionId, message)
        logError(out, args.json, executionId, message)
        return 1
      }
      token = issued.data.token
      const rights = rightsLine(issued.data.extraCapabilities)
      if (rights) {
        args.warnings = [...(args.warnings ?? []), rights]
        if (!args.json) out.log(rights)
      }
    } catch (error) {
      const message = `Could not issue delegation token for ${args.name}: ${error instanceof Error ? error.message : String(error)}`
      await markLaunchFailed(api, executionId, parentExecutionId, message)
      logError(out, args.json, executionId, message)
      return 1
    }
  }
  let effectiveCwd = args.cwd
  if (args.worktree || target.route.workspaceStrategy === 'worktree') {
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
      await markLaunchFailed(api, executionId, parentExecutionId, message)
      logError(out, args.json, executionId, message)
      return 1
    }
  }
  const liveCapture = process.env.PROJECTS_LIVE_CAPTURE
  const apiBaseUrl = api.baseUrl ?? process.env.PROJECTS_API_URL
  const hasCustomHome = Boolean(
    target.route.env?.HOME &&
    resolve(target.route.env.HOME) !== resolve(env.homeDir)
  )
  const injection: Record<string, string> = {
    PROJECTS_EXECUTION_ID: executionId,
    ...(parentExecutionId
      ? { PROJECTS_PARENT_SESSION: parentExecutionId }
      : {}),
    PROJECTS_LAUNCHED_BY: 'eight76',
    PROJECTS_ORGANIZATION_ID: api.organizationId,
    ...(apiBaseUrl ? { PROJECTS_API_URL: apiBaseUrl } : {}),
    ...(created.runId ? { PROJECTS_RUN_ID: created.runId } : {}),
    ...(briefId ? { PROJECTS_BRIEF_ID: briefId } : {}),
    ...(token ? { PROJECTS_DELEGATION_TOKEN: token } : {}),
    ...(liveCapture ? { PROJECTS_LIVE_CAPTURE: liveCapture } : {}),
    ...(hasCustomHome && !target.route.env?.PROJECTS_DAEMON_DIR
      ? { PROJECTS_DAEMON_DIR: daemonPaths(env.homeDir, process.env).dir }
      : {}),
  }
  const childEnv = buildChildEnv(process.env, injection, target.route.env ?? {})
  if (childEnv.error) {
    await markLaunchFailed(api, executionId, parentExecutionId, childEnv.error)
    logError(out, args.json, executionId, childEnv.error)
    return 1
  }
  const mcpTools = await checkInstallMcpTools(target.route, effectiveCwd, env)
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
  const recorded = launchModel(target.route).record
  const command = buildInteractiveHarnessCommand({
    harness: target.harness,
    model: target.route.omitModelFlag
      ? undefined
      : (recorded ?? target.route.model),
    effort: target.route.effort,
    access: target.route.access,
    extraArgs: target.route.args,
    prompt: initialPrompt,
    sessionId: sessionUuid,
    forwardEnvNames: Object.keys(injection),
  })
  const setEnv: Record<string, string> = {
    ...(childEnv.env.PATH ? { PATH: childEnv.env.PATH } : {}),
    ...(target.route.env ?? {}),
    ...injection,
  }
  // Strip host nesting vars unless explicitly requested by the route so tmux
  // panes do not refuse to start inside an enclosing harness session.
  const hostNestingVars = [
    'CLAUDECODE',
    'CLAUDE_CODE_ENTRYPOINT',
    'CLAUDE_CODE_SSE_PORT',
  ] as const
  for (const key of hostNestingVars) {
    if (!(key in (target.route.env ?? {}))) {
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
    await markLaunchFailed(api, executionId, parentExecutionId, message)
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
    target.route.env?.HOME ??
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
      harness: harnessCatalogKey(target.harness),
      model: recorded,
      ...(recorded
        ? {
            launchSelection: {
              source: 'run-attach' as const,
              harness: harnessCatalogKey(target.harness),
              model: recorded,
              ...(target.route.effort ? { effort: target.route.effort } : {}),
              ...(target.route.account &&
              /^[a-z0-9][a-z0-9._@+-]{0,119}$/i.test(target.route.account)
                ? { account: target.route.account }
                : {}),
            },
          }
        : {}),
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

  const check = await checkLaunch({
    api,
    executionId,
    local: true,
    timeoutMs: args.confirmTimeoutMs,
    clock: deps.confirm,
  })
  if (check.status === 'failed')
    return logRefused(out, args, executionId, check.reason)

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
    `${args.name}: started in tmux session ${args.name} as ${executionId} on route ${target.routeName}. Attach with: tmux attach -t ${args.name}`
  )
  out.log(`tap: ${tap}`)
  return 0
}

/**
 * Identity of a calling session: the harness from the caller's ref, else from
 * the environment the command runs in, so it never shows an unknown harness.
 */
export function callingIdentity(
  callerNativeRef: string | undefined,
  env: Record<string, string | undefined>
): { role: 'orchestrator'; source: 'observed' | 'reported'; harness?: string } {
  const harness = callerNativeRef
    ? callerNativeRef.slice(0, callerNativeRef.indexOf(':'))
    : harnessFromEnv(env)
  return {
    role: 'orchestrator',
    source: harness ? 'observed' : 'reported',
    ...(harness ? { harness } : {}),
  }
}

/**
 * Opens the record of a calling conversation that its harness names but 876
 * has no session for yet. It never creates a session for an unknown caller.
 */
export async function createParentOrchestratorExecution(
  api: DelegationApi,
  args: Pick<RunArgs, 'brief' | 'issue' | 'cwd' | 'name'>,
  title: string | undefined,
  callerNativeRef: string
): Promise<{ executionId: string | null } | { outage: string }> {
  const startSession = api.projects?.agentSessions?.start
  if (typeof startSession !== 'function') return { executionId: null }

  let projectId: string | undefined
  let projectKey: string | undefined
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
      }
    }
  }

  // A hooked caller's own session is bound only to an Issue it names
  // (--issue). The Brief's Issue belongs to whoever planned it, so a caller
  // without an Issue stays on "no Issue" rather than borrowing that one.
  const issueKey = args.issue

  if (!projectId && !issueKey) {
    const manifest = readProjectManifest(args.cwd)
    if (manifest.status === 'ok') {
      projectKey = manifest.manifest.project
    }
  }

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
      nativeRef: callerNativeRef,
      identity: callingIdentity(callerNativeRef, process.env),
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
  out: { log(message: string): void; error?(message: string): void },
  argv: string[],
  deps: RunDeps = {}
): Promise<number> {
  const parsed = parseRunArgs(argv, deps.cwd ?? process.cwd())
  if ('error' in parsed) {
    out.log(parsed.error)
    out.log(RUN_USAGE)
    return 2
  }
  const selectedProfile = parsed.profile
    ? await readLegacyLaunchProfile(env, parsed.profile)
    : undefined
  if (selectedProfile && !selectedProfile.ok) {
    logError(out, parsed.json, undefined, selectedProfile.error)
    return 2
  }
  const args = { ...selectedProfile?.profile, ...parsed }
  const api =
    deps.api === undefined ? await resolveDelegationApi(env.homeDir) : deps.api
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const note = (message: string) => {
    if (args.json) (out.error ?? console.error)(message)
    else out.log(message)
  }
  const launchType = await requestedAgentType(
    api.projects,
    api.organizationId,
    args.type
  )
  if (!launchType.ok) {
    logError(out, args.json, undefined, launchType.error)
    return 2
  }
  if (selectedProfile?.warning) note(`Warning: ${selectedProfile.warning}`)
  let harness: string | undefined = args.harness
  let model: string | undefined = args.model
  // The saved account or a tool named as `--account` picks the list the model
  // is checked against. It is not copied onto the request: the account already
  // names the install.
  let checkHarness = harness
  if (!checkHarness && args.account) {
    const namedTool = launchHarnessId(args.account)
    if (namedTool) checkHarness = namedTool
    else {
      const accounts = await readAccountsConfig(env.homeDir).catch(() => null)
      const instance = Object.values(accounts?.instances ?? {}).find(
        (item) => item.id === args.account || item.accountKey === args.account
      )
      if (instance)
        checkHarness = launchHarnessId(instance.harness) ?? instance.harness
    }
  }
  if (checkHarness || (model && !args.account)) {
    const resolved = await resolveLaunchModel(env.homeDir, api, {
      ...(checkHarness ? { harness: checkHarness } : {}),
      ...(model ? { model } : {}),
    })
    if (!resolved.ok) {
      logError(out, args.json, undefined, resolved.error)
      return 2
    }
    if (resolved.warning) note(`Warning: ${resolved.warning}`)
    if (resolved.note) note(resolved.note)
    if (
      !parsed.harness &&
      !selectedProfile?.profile?.harness &&
      !args.account &&
      resolved.harness
    )
      harness = resolved.harness
    if (model && !resolved.omitModelFlag && resolved.model)
      model = resolved.model
    if (resolved.omitModelFlag) model = undefined
  }
  // The calling session, when one is known. An orchestrator only records it.
  let callerId = args.parent
    ? null
    : ((await (
        deps.parentExecutionId ?? (() => resolveCallingExecutionId(env.homeDir))
      )()) ?? null)
  let parentExecutionId: string | null = args.parent ?? null
  const target = {
    ...(harness ? { harness } : {}),
    ...(args.account ? { account: args.account } : {}),
    ...(model ? { model } : {}),
    ...(args.effort ? { effort: args.effort } : {}),
  }
  // `--name` is the tmux/internal name; the title people read comes from the
  // Brief, `--title` or the heading of the file the prompt names.
  const title = await resolveRunTitle(args)
  const request = {
    ...(title ? { title } : {}),
    ...(args.issue ? { issue: args.issue } : {}),
    ...(args.brief
      ? {
          briefId: args.brief,
          ...(args.prompt ? { continuationNote: args.prompt } : {}),
        }
      : { task: args.prompt || 'Interactive session' }),
    ...(args.allowOpenDecisions ? { allowOpenDecisions: true } : {}),
    ...(args.type ? { role: args.type } : {}),
    target,
  }
  const id = newOfflineExecutionId()
  const offline = async (outage: string) => {
    if (
      args.grants ||
      launchType.type.authority === 'orchestrator' ||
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
    if (!args.name) {
      const named = args.fix ? firstWords(args.prompt) || args.brief : ''
      if (!named) {
        logError(out, args.json, undefined, '--name is required.')
        return 2
      }
      args.name = named
    }
    return launchOffline(env, out, {
      id,
      organizationId: api.organizationId,
      outage,
      parentExecutionId,
      cwd: args.cwd,
      ...(args.access ? { access: args.access } : {}),
      worktree: args.worktree,
      request,
      prompt: args.prompt,
      json: args.json,
      reportPath: args.report,
      maxRuntimeMs: args.maxRuntimeMs,
      ...(args.attach
        ? {
            sessionName: args.name,
            attach: async ({ command, cwd, env, injection, route, prompt }) => {
              const interactive = buildInteractiveHarnessCommand({
                harness: route.harness,
                model: route.omitModelFlag ? undefined : route.model,
                effort: route.effort,
                access: route.access,
                extraArgs: route.args,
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
                setEnv: { ...route.env, ...injection },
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
  if (!args.parent && !callerId) {
    // A conversation that names itself but has no record yet gets its own.
    const caller = parseParentSession(process.env[PARENT_SESSION_ENV]?.trim())
    const callerNativeRef =
      caller && 'nativeRef' in caller
        ? formatNativeRef(caller.nativeRef)
        : undefined
    if (callerNativeRef) {
      const opened = await createParentOrchestratorExecution(
        api,
        args,
        title,
        callerNativeRef
      )
      if ('outage' in opened) return offline(opened.outage)
      if (opened.executionId) {
        callerId = opened.executionId
        if (!args.json)
          out.log(
            `Bound this launch to your session ${callerId} (${callerNativeRef}).`
          )
      }
    }
  }
  const placement = await placeLaunch({
    type: launchType.type,
    parent: args.parent,
    callerId,
    brief: args.brief,
    issue: args.issue,
    issueOrchestrators: () =>
      findIssueOrchestrators(api, args, projectsRequestDeadline()),
  })
  if (placement.kind === 'outage') return offline(placement.message)
  // A refused placement is one problem of the launch check below.
  let placementRefusal: { message: string; candidates: string[] } | null = null
  if (placement.kind === 'refused') {
    const outage = await probeDelegationOutage(api)
    if (outage) return offline(outage.message)
    placementRefusal = {
      message: placement.message,
      candidates: placement.candidates ?? [],
    }
  }
  const independent = placement.kind === 'independent'
  const launchedBy = independent ? placement.launchedBy : null
  if (placement.kind === 'parent') {
    parentExecutionId = placement.parentExecutionId
    if (placement.source === 'issue-orchestrator') {
      const line = `No calling session was found; this launch runs under ${parentExecutionId}, the live orchestrator on its Issue.`
      args.warnings = [...(args.warnings ?? []), line]
      if (!args.json) out.log(line)
    }
  }
  // An independent launch is not under the caller, so it takes none of the
  // caller's ceiling; the API refuses it to a delegated worker token.
  const authority = parentExecutionId
    ? await resolveLaunchCapabilities(
        api,
        parentExecutionId,
        launchType.type.authority === 'orchestrator',
        args.grants
      )
    : {}
  if (authority.error) {
    logError(out, args.json, undefined, authority.error)
    return 1
  }
  let attachTarget: ResolvedAttachTarget | undefined
  if (args.attach) {
    const resolved = await resolveAttachTarget(env, {
      ...args,
      ...(harness ? { harness } : {}),
      ...(model ? { model } : {}),
    })
    if ('error' in resolved) {
      out.log(resolved.error)
      return 1
    }
    attachTarget = resolved
    const quota = await runUsageStep(
      {
        candidates: [{ name: resolved.routeName, route: resolved.route }],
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
      const check = await deps.preflight(resolved.route, resolved.routeName)
      if (!check.ok) {
        out.log(check.message ?? 'Preflight failed.')
        return 1
      }
    } else {
      const installCheck = await checkLocalInstallBeforeLaunch({
        env,
        cwd: args.cwd,
        resolved: { route: resolved.route, routeName: resolved.routeName },
        checkBinary: !deps.startTmux && Boolean(env.pathDirs?.length),
        checkAuth: !deps.startTmux,
      })
      if (!installCheck.ok) {
        out.log(installCheck.message ?? 'Preflight failed.')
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
  }
  const checkSettings = await launchCheckSettings(
    api.projects,
    api.organizationId
  )
  const checkDeps = launchCheckDeps({ api, env, cwd: args.cwd, target })
  const queueParent = parentExecutionId ?? null
  const checks = await runLaunchCheck(
    {
      name: { value: args.name, required: true },
      prompt: args.prompt,
      cwd: args.cwd,
      machine: { local: true, label: 'this machine' },
      type: launchType.type,
      packages: { setting: checkSettings.packageInstall },
      ...(target.harness ? { harness: target.harness } : {}),
      ...(target.account ? { account: target.account } : {}),
      ...(target.model ? { model: target.model } : {}),
      ...(args.brief ? { brief: args.brief } : {}),
      ...(args.issue ? { issue: args.issue } : {}),
      ...(args.join ? { join: true } : {}),
      ...(args.again ? { again: true } : {}),
      ...(args.ignoreUsage ? { ignoreUsage: true } : {}),
      ...(queueParent && !independent
        ? {
            queue: {
              parentExecutionId: queueParent,
              limit: checkSettings.maxQueuedLaunches,
            },
          }
        : {}),
      fix: Boolean(args.fix),
    },
    {
      ...checkDeps,
      // The attached path checked its own route above.
      checkRoute: async () => {
        if (args.attach) return null
        const installCheck = await checkLocalInstallBeforeLaunch({
          env,
          cwd: args.cwd,
          target,
          checkBinary: !deps.client,
          checkAuth: !deps.client,
        })
        return routeCheckFrom(installCheck, target.harness ?? target.account)
      },
      ...(placementRefusal
        ? {
            placement: async () => ({
              ok: false as const,
              ...placementRefusal!,
            }),
          }
        : {}),
    }
  )
  const named = checks.find((check) => check.code === 'name' && check.value)
  if (named?.value) args.name = named.value
  const problems = launchProblems(checks)
  if (problems.length || args.dryRun) {
    const answer = problems.length
      ? refusedAnswer(checks)
      : {
          ok: true,
          state: 'started' as const,
          executionId: null,
          reason: null,
          checks,
        }
    if (args.json)
      out.log(
        JSON.stringify(
          { ...answer, ...(args.dryRun ? { dryRun: true } : {}) },
          null,
          2
        )
      )
    else {
      if (problems.length)
        out.log(
          `Refused: ${problems.length === 1 ? 'one problem stops' : `${problems.length} problems stop`} this launch. Nothing was started.`
        )
      else out.log(`Dry run: ${args.name} would start. Nothing was started.`)
      for (const line of formatLaunchChecks(checks)) out.log(line)
    }
    return problems.length ? 1 : 0
  }
  for (const check of checks)
    if (check.ok && check.notice) {
      args.warnings = [...(args.warnings ?? []), check.message]
      if (!args.json) out.log(check.message)
    }
  const created = await api.projects.delivery.delegations.create(
    api.organizationId,
    {
      ...request,
      ...(parentExecutionId
        ? { parentExecutionId }
        : launchedBy
          ? { parentExecutionId: launchedBy }
          : {}),
      ...(independent ? { independent: true } : {}),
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
  const executionId = created.data.executionId
  const parent = parentExecutionId ?? undefined
  try {
    const client = deps.client
      ? await deps.client()
      : await ensureDaemon({
          homeDir: env.homeDir,
          daemonEntry: daemonEntryOf(process.argv[1] ?? ''),
          env: process.env,
          startTimeoutMs: 3000,
        })
    if (!client) {
      const message = `No local daemon is running (${daemonPaths(env.homeDir).socket}); nothing was started. Run eight76 daemon start.`
      await markLaunchFailed(api, executionId, parent, message)
      out.log(message)
      return 1
    }
    if (attachTarget) {
      return await runAttached(
        env,
        out,
        args,
        api,
        parent,
        attachTarget,
        created.data,
        client,
        deps,
        authority.capabilities
      )
    }
    return await runDelegated(
      env,
      out,
      args,
      api,
      parent,
      created.data,
      client,
      deps,
      authority.capabilities
    )
  } catch (error) {
    await markLaunchFailed(
      api,
      executionId,
      parent,
      error instanceof Error ? error.message : String(error)
    )
    throw error
  }
}

/** Where a delegate launch found its parent session. */
export type DelegateParentSource =
  'flag' | 'environment' | 'native-session' | 'started' | 'issue-orchestrator'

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
  // A conversation whose hook could not export its ref (remote-control,
  // desktop) still names itself through the harness's own variables.
  const callerNativeRef =
    caller && 'nativeRef' in caller
      ? formatNativeRef(caller.nativeRef)
      : nativeRefFromEnv(process.env)
  if (!callerNativeRef) return { executionId: null }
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
