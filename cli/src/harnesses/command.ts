import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, win32 } from 'node:path'

import {
  HARNESS_LAUNCH_PROFILES,
  type HarnessLaunchProfile,
  type LaunchHarnessId,
} from '@876/projects/ai-catalog/seed'
import {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from '../canonical.js'
import type { HarnessId } from '../harness.js'
import { isValidModelToken } from '../model-token.js'
import { tomlSection } from '../sync.js'

export type DelegationSpec = {
  taskId: string
  briefId: string
  harness: HarnessId
  model?: string
  /** When true, `model` is recorded but not passed as a flag. The tool uses its default. */
  omitModelFlag?: boolean
  effort?: string
  role?: string
  capabilities?: string[]
  cwd?: string
  timeoutMs?: number
  access: 'standard' | 'trusted'
  /** The agent type does not edit files: start in the tool's read-only mode when it has one. */
  readOnly?: boolean
}

export class DelegationCommandError extends Error {
  constructor(
    public readonly code: 'MODEL_UNSUPPORTED' | 'ACCESS_MODE_UNSUPPORTED',
    message: string
  ) {
    super(message)
  }
}

export type DelegatedCommandOptions = {
  nativeSessionId?: string
  /** The worker's Claude config dir; defaults to CLAUDE_CONFIG_DIR, then ~/.claude. */
  claudeConfigDir?: string
  args?: readonly string[]
}

export function headlessAccessFor(harness: HarnessId): 'standard' | 'trusted' {
  return HARNESS_LAUNCH_PROFILES[harness]?.fullAccessFlags?.length
    ? 'trusted'
    : 'standard'
}

export function headlessAccessWarning(harness: HarnessId): string | undefined {
  if (headlessAccessFor(harness) === 'standard')
    return `${harness} has no full-access flag; it may stop at a permission prompt.`
}

function hasFlagOption(
  args: readonly string[] | undefined,
  flag: string
): boolean {
  return (
    args?.some((arg) => arg === flag || arg.startsWith(`${flag}=`)) ?? false
  )
}

function omitFlagOption(flags: readonly string[], flag: string): string[] {
  const result: string[] = []
  for (let i = 0; i < flags.length; i++) {
    const arg = flags[i]!
    if (arg === flag) {
      if (i + 1 < flags.length && !flags[i + 1]!.startsWith('-')) i++
      continue
    }
    if (arg.startsWith(`${flag}=`)) continue
    result.push(arg)
  }
  return result
}

function omitEffortOptions(
  args: readonly string[],
  profile: HarnessLaunchProfile
): string[] {
  const remaining = profile.effortFlags.reduce(
    (result, flag) => omitFlagOption(result, flag),
    [...args]
  )
  if (profile.configEffortFlags.length === 0) return remaining

  const result: string[] = []
  for (let index = 0; index < remaining.length; index++) {
    const arg = remaining[index]!
    const equals = arg.indexOf('=')
    const flag = equals < 0 ? arg : arg.slice(0, equals)
    const value = equals < 0 ? remaining[index + 1] : arg.slice(equals + 1)
    if (
      profile.configEffortFlags.includes(flag) &&
      value &&
      /^\s*model_reasoning_effort\s*=/.test(value)
    ) {
      if (equals < 0) index++
      continue
    }
    result.push(arg)
  }
  return result
}

/**
 * Headless Claude workers keep the login, hooks, MCP servers and the
 * repository's CLAUDE.md, but skip the account's orchestrator context: every
 * enabled plugin, auto memory and the user-level CLAUDE.md. Passed as
 * `--settings` JSON, which Claude Code layers over the user settings.
 */
export function leanClaudeSettings(configDir: string): string {
  let enabled: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(
      readFileSync(join(configDir, 'settings.json'), 'utf8')
    ) as { enabledPlugins?: Record<string, unknown> }
    enabled = parsed.enabledPlugins ?? {}
  } catch {
    // No readable settings: nothing to disable.
  }
  return JSON.stringify({
    enabledPlugins: Object.fromEntries(
      Object.keys(enabled).map((name) => [name, false])
    ),
    autoMemoryEnabled: false,
    env: { CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' },
    claudeMdExcludes: [join(configDir, 'CLAUDE.md')],
  })
}

/** Build a headless command without silently dropping requested settings. */
export function buildDelegatedHarnessCommand(
  spec: DelegationSpec,
  prompt: string,
  commandOptions?: DelegatedCommandOptions
): string[] {
  const profile: HarnessLaunchProfile = HARNESS_LAUNCH_PROFILES[spec.harness]
  const options: string[] = []
  if (spec.model && !spec.omitModelFlag) {
    const trimmedModel = spec.model.trim()
    if (!isValidModelToken(trimmedModel)) {
      throw new DelegationCommandError(
        'MODEL_UNSUPPORTED',
        `Invalid model "${spec.model}" for ${spec.harness}`
      )
    }
    const flag = profile.modelFlags[0]
    if (!flag)
      throw new DelegationCommandError(
        'MODEL_UNSUPPORTED',
        `${spec.harness} does not support model selection`
      )
    const model =
      spec.harness === 'opencode' && spec.effort
        ? `${trimmedModel.split('#')[0]}#${spec.effort}`
        : trimmedModel
    options.push(flag, model)
  }
  if (spec.effort && spec.harness !== 'opencode') {
    if (profile.effortFlags[0])
      options.push(profile.effortFlags[0], spec.effort)
    else if (profile.configEffortFlags[0])
      options.push(
        profile.configEffortFlags[0],
        `model_reasoning_effort=${JSON.stringify(spec.effort)}`
      )
    else
      throw new DelegationCommandError(
        'MODEL_UNSUPPORTED',
        `${spec.harness} does not support effort selection`
      )
  }
  let extraArgs =
    spec.effort && commandOptions?.args
      ? omitEffortOptions(commandOptions.args, profile)
      : commandOptions?.args
  if (spec.model && extraArgs)
    extraArgs = profile.modelFlags.reduce(
      (args, flag) => omitFlagOption(args, flag),
      [...extraArgs]
    )
  const readOnly = Boolean(spec.readOnly && profile.readOnlyFlags.length)
  if (readOnly && !hasFlagOption(extraArgs, profile.readOnlyFlags[0]!))
    options.push(...profile.readOnlyFlags)
  if (spec.access === 'trusted' && !readOnly) {
    const [trustedFlag, ...values] = profile.fullAccessFlags
    if (!trustedFlag) {
      throw new DelegationCommandError(
        'ACCESS_MODE_UNSUPPORTED',
        `${spec.harness} cannot represent trusted access`
      )
    }
    if (values.length && extraArgs)
      extraArgs = omitFlagOption(extraArgs, trustedFlag)
    if (!hasFlagOption(extraArgs, trustedFlag))
      options.push(trustedFlag, ...values)
  }
  const tapFlags = hasFlagOption(extraArgs, '--output-format')
    ? omitFlagOption(profile.tap.flags, '--output-format')
    : profile.tap.flags
  options.push(...tapFlags)
  if (
    profile.tap.sessionIdFlag &&
    commandOptions?.nativeSessionId &&
    !hasFlagOption(extraArgs, profile.tap.sessionIdFlag)
  ) {
    options.push(profile.tap.sessionIdFlag, commandOptions.nativeSessionId)
  }
  if (spec.harness === 'claude' && !hasFlagOption(extraArgs, '--settings')) {
    const configDir =
      commandOptions?.claudeConfigDir ||
      process.env.CLAUDE_CONFIG_DIR?.trim() ||
      join(homedir(), '.claude')
    options.push('--settings', leanClaudeSettings(configDir))
  }
  if (extraArgs?.length) options.push(...extraArgs)
  return [
    profile.binaries[0]!,
    ...profile.command,
    ...options,
    ...(profile.prompt.kind === 'flag' ? [profile.prompt.flags[0]!] : []),
    prompt,
  ]
}

/**
 * Codex starts stdio MCP servers with a fixed environment allowlist, so the
 * worker's delegation token and checkout never reach the Projects MCP unless
 * named in `env_vars`. Without them the MCP falls back to the host operator
 * credential, losing delegated scoping, comment authorship and docs paths. A
 * Codex home without the server also needs its command and args as overrides.
 */
function commandBinaryName(command: readonly string[]): string {
  const file = command[0] ?? ''
  return process.platform === 'win32'
    ? win32
        .basename(file)
        .replace(/\.(cmd|exe|bat)$/i, '')
        .toLowerCase()
    : basename(file)
}

/** Whether the worker's Codex home lacks a config.toml entry for 876 Projects. */
export function codexMcpServerMissing(
  env: Readonly<Record<string, string | undefined>>
): boolean {
  const home = env.HOME?.trim() || env.USERPROFILE?.trim() || homedir()
  const codexHome = env.CODEX_HOME?.trim() || join(home, '.codex')
  try {
    const config = readFileSync(join(codexHome, 'config.toml'), 'utf8')
    return tomlSection(config, 'codex') === null
  } catch {
    return true
  }
}

export function forwardCodexMcpEnv(
  command: readonly string[],
  names: readonly string[],
  serverMissing: boolean
): string[] {
  if (commandBinaryName(command) !== 'codex' || names.length === 0)
    return [...command]
  const list = names.map((name) => JSON.stringify(name)).join(',')
  const prefix = `mcp_servers.${PROJECTS_MCP_SERVER_NAME}`
  const serverOptions = serverMissing
    ? [
        '-c',
        `${prefix}.command=${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`,
        '-c',
        `${prefix}.args=${JSON.stringify(CANONICAL_PROJECTS_MCP.args)}`,
      ]
    : []
  return [
    command[0]!,
    ...serverOptions,
    '-c',
    `${prefix}.env_vars=[${list}]`,
    ...command.slice(1),
  ]
}

export function buildHarnessCommand(
  id: LaunchHarnessId,
  prompt: string
): string[] {
  const profile = HARNESS_LAUNCH_PROFILES[id]
  return [
    profile.binaries[0]!,
    ...profile.command,
    ...(profile.prompt.kind === 'flag' ? [profile.prompt.flags[0]!] : []),
    prompt,
  ]
}

export function commandProfile(
  command: string[]
): HarnessLaunchProfile | undefined {
  const binary = commandBinaryName(command)
  return Object.values(HARNESS_LAUNCH_PROFILES).find((profile) =>
    profile.binaries.includes(binary)
  )
}

export function extractHarnessIdentity(command: string[]): {
  rawModelIdentifier?: string
  rawReasoningEffort?: string
} {
  const profile = commandProfile(command)
  if (!profile) return {}
  let model: string | undefined
  let effort: string | undefined
  for (let i = 1; i < command.length; i++) {
    const arg = command[i]!
    if (arg === '--') break
    if (profile.prompt.kind === 'flag' && profile.prompt.flags.includes(arg)) {
      i++
      continue
    }
    const equals = arg.indexOf('=')
    const name = equals < 0 ? arg : arg.slice(0, equals)
    const modelFlag = profile.modelFlags.includes(name)
    const effortFlag = profile.effortFlags.includes(name)
    const configFlag = profile.configEffortFlags.includes(name)
    if (!modelFlag && !effortFlag && !configFlag) continue
    const value = equals < 0 ? command[++i] : arg.slice(equals + 1)
    if (!value || value.startsWith('-')) continue
    if (modelFlag) model = value
    if (effortFlag) effort = value
    if (configFlag && value.startsWith('model_reasoning_effort='))
      effort = value
        .slice('model_reasoning_effort='.length)
        .replace(/^['"]|['"]$/g, '')
  }
  // Current OpenCode encodes the variant in provider/model#variant.
  if (profile.id === 'opencode' && model?.includes('#')) {
    const split = model.lastIndexOf('#')
    effort = model.slice(split + 1)
    model = model.slice(0, split)
  }
  return {
    ...(model ? { rawModelIdentifier: model } : {}),
    ...(effort ? { rawReasoningEffort: effort } : {}),
  }
}

/** Locate prompt values without mistaking trailing model/config values for text. */
export function injectWorkerPrompt(
  command: string[],
  transform: (prompt: string) => string
): string[] {
  const profile = commandProfile(command)
  const result = [...command]
  if (!profile) return result // Wrappers remain explicit caller-owned commands.
  if (profile.prompt.kind === 'flag' || profile.prompt.inlineFlags) {
    const flags =
      profile.prompt.kind === 'flag'
        ? profile.prompt.flags
        : profile.prompt.inlineFlags!
    const index = command.findIndex(
      (arg, i) =>
        i > 0 &&
        flags.some(
          (flag) =>
            (profile.prompt.kind === 'flag' && arg === flag) ||
            arg.startsWith(`${flag}=`)
        )
    )
    if (index >= 0) {
      const arg = command[index]!
      const equals = arg.indexOf('=')
      if (equals >= 0)
        result[index] =
          `${arg.slice(0, equals + 1)}${transform(arg.slice(equals + 1))}`
      else if (command[index + 1] && !command[index + 1]!.startsWith('-'))
        result[index + 1] = transform(command[index + 1]!)
      return result
    }
    if (profile.prompt.kind === 'flag') return result
  }
  const values = [
    ...profile.valueFlags,
    ...profile.modelFlags,
    ...profile.effortFlags,
    ...profile.configEffortFlags,
  ]
  let literal = false
  for (let i = 1; i < command.length; i++) {
    const arg = command[i]!
    if (!literal && arg === '--') {
      literal = true
      continue
    }
    if (!literal && values.includes(arg)) {
      i++
      continue
    }
    if (
      !literal &&
      (arg.startsWith('-') ||
        (i <= profile.command.length && profile.command[i - 1] === arg))
    )
      continue
    result[i] = transform(arg)
    break
  }
  return result
}
