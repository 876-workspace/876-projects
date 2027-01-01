import { createHash } from 'node:crypto'
import { spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parse as parseToml } from 'smol-toml'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESS_MODELS,
  deriveHarnessAliases,
  newestClaudeModelKeys,
  type HarnessModelProbeParser,
} from '@876/projects/ai-catalog/seed'
import { resolveMcpLaunch, type McpLaunch } from '../canonical.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import { harnessDisplayName, type HarnessId } from '../harness.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { harnessConfigPaths } from '../harnesses/adapters.js'
import { findBinary } from '../harnesses/shared.js'
import { isValidModelToken, launchModel } from '../model-token.js'
import { registrationStatus } from '../registration.js'
import { nonInteractiveGitEnv } from './git-env.js'
import {
  describeInstallCommand,
  packageInstallCommand,
  installsInOwnGroup,
  killInstallOnAbort,
  withFolderInstallLock,
  type InstallCommand,
} from './launch/packages.js'
import { parseHarnessEnd } from './quota-parsers.js'
import { spawnHarnessProcess } from './processes.js'
import { checkSecretLookingEnv, readAccountsForLaunch } from './accounts.js'
import {
  LaunchTargetError,
  mapResolvedLaunch,
  resolveLaunchTarget,
  type InstallRoute,
  type LaunchTarget,
} from './launch-target.js'
import {
  runEligibilityStep,
  type EligibilityCandidate,
  type EligibilityCheck,
} from './eligibility.js'
import { redactSecrets } from './redact.js'
import {
  ROOT_REFUSAL_PATTERN,
  headlessInstallEnv,
  rootSandboxFailure,
  runningAsRoot,
} from './root-sandbox.js'
import {
  getHarnessAuthCheckCommand,
  runUsageStep,
  type UsageCandidate,
  type UsageStepDeps,
} from './usage-preflight.js'

export { getHarnessAuthCheckCommand }

/**
 * Upper bound for the preflight check that the Projects MCP server starts.
 */
export const MCP_START_PROBE_TIMEOUT_MS = 90_000

export type ProbeMcpFn = (host: HostEnvironment) => Promise<string | null>

export type ProbeHeadlessLaunchFn = (
  route: InstallRoute,
  host: HostEnvironment,
  isRoot: boolean
) => Promise<string | null>

/**
 * Starts the harness with the trusted flag the daemon passes headless and the
 * env it would get, and reports why it refused. Claude Code checks the flag
 * (and root) before it reads any prompt, so `--version` spends no tokens.
 */
export const probeHeadlessLaunch: ProbeHeadlessLaunchFn = async (
  route,
  host,
  isRoot
) => {
  const harness = route.harness as HarnessId
  const launch = HARNESS_LAUNCH_PROFILES[harness]
  if (route.access === 'standard' || !launch?.fullAccessFlags.length)
    return null
  const installEnv = headlessInstallEnv(route, isRoot)
  const path = [
    ...(installEnv.PATH?.split(host.pathSeparator) ?? []),
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  const env = { ...process.env, ...installEnv, PATH: path }
  const binary =
    host.platform === 'win32'
      ? await findBinary(
          hostEnvironmentFromProcess(env, host.platform),
          launch.binaries
        )
      : launch.binaries[0]
  if (!binary)
    return 'The harness executable could not be found for the permission probe.'
  return await new Promise<string | null>((resolvePromise) => {
    let output = ''
    let settled = false
    const done = (value: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise(value)
    }
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {}
      done('The harness permission probe timed out before returning a verdict.')
    }, 15_000)
    timer.unref?.()
    let child: ReturnType<typeof nodeSpawn> | undefined
    try {
      child = spawnHarnessProcess(
        binary,
        [...launch.fullAccessFlags, '--version'],
        {
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      )
    } catch (error) {
      return done(
        redactSecrets(
          error instanceof Error ? error.message : String(error),
          Object.values(installEnv)
        )
      )
    }
    const record = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-2000)
    }
    child.stdout?.on('data', record)
    child.stderr?.on('data', record)
    child.on('error', (error) =>
      done(redactSecrets(error.message, Object.values(installEnv)))
    )
    child.on('close', (code) =>
      done(
        code === 0 && !ROOT_REFUSAL_PATTERN.test(output)
          ? null
          : redactSecrets(output.trim(), Object.values(installEnv)) ||
              `exited with code ${code}`
      )
    )
  })
}

export type ProbeVersionFn = (
  harnessId: HarnessId,
  host: HostEnvironment,
  installEnv?: Record<string, string>
) => Promise<string | null>

export const HARNESS_VERSION_COMMANDS = Object.fromEntries(
  Object.entries(HARNESS_LAUNCH_PROFILES).map(([id, launch]) => [
    id,
    [launch.binaries[0]!, ...launch.probes.version],
  ])
) as Record<HarnessId, string[]>

const VERSION_PATTERN = /(\d+\.\d+\.\d+[^\s]*)/

export async function probeHarnessVersion(
  harnessId: HarnessId,
  host: HostEnvironment,
  installEnv?: Record<string, string>
): Promise<string | null> {
  const command = HARNESS_VERSION_COMMANDS[harnessId]
  if (!command) return null
  const path = [
    ...(installEnv?.PATH?.split(host.pathSeparator) ?? []),
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  const env = { ...process.env, ...(installEnv ?? {}), PATH: path }
  const binary =
    host.platform === 'win32'
      ? await findBinary(
          hostEnvironmentFromProcess(env, host.platform),
          HARNESS_LAUNCH_PROFILES[harnessId].binaries
        )
      : command[0]
  if (!binary) return null
  let child: ReturnType<typeof nodeSpawn>
  try {
    child = spawnHarnessProcess(binary, command.slice(1), {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return null
  }
  if (!child || typeof child.on !== 'function') return null
  try {
    const output = await new Promise<string | null>((resolve) => {
      let stdout = ''
      let settled = false
      const done = (value: string | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      }
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {
          // Already gone; the exit handler settles below.
        }
        done(null)
      }, 5000)
      timer.unref?.()
      child.stdout?.on('data', (chunk) => {
        stdout += String(chunk)
      })
      child.on('error', () => done(null))
      child.on('exit', () => done(stdout))
    })
    if (!output) return null
    return VERSION_PATTERN.exec(output)?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * Start the configured Projects MCP server and complete an MCP initialize handshake.
 */
export async function probeProjectsMcp(
  host: HostEnvironment,
  options: { timeoutMs?: number; launch?: McpLaunch } = {}
): Promise<string | null> {
  if (process.env.EIGHT76_SKIP_MCP_START_PROBE === '1') return null
  const timeoutMs = options.timeoutMs ?? MCP_START_PROBE_TIMEOUT_MS
  const launch = options.launch ?? resolveMcpLaunch()
  const path = [
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  let child: ReturnType<typeof nodeSpawn>
  try {
    child = nodeSpawn(launch.command, launch.args, {
      env: { ...process.env, PATH: path },
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    })
  } catch (error) {
    return `Projects MCP failed to start: ${error instanceof Error ? error.message : String(error)}`
  }
  return await new Promise<string | null>((resolvePromise) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const stop = () => {
      const pid = child.pid
      for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
        try {
          if (pid && process.platform !== 'win32') process.kill(-pid, signal)
          else child.kill(signal)
        } catch {
          // already gone
        }
      }
    }
    const done = (value: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      stop()
      resolvePromise(value)
    }
    const detail = () => {
      const tail = redactSecrets(stderr.trim()).slice(-500)
      return tail ? `: ${tail}` : ''
    }
    const command = [launch.command, ...launch.args].join(' ')
    const timer = setTimeout(
      () =>
        done(
          `Projects MCP (${command}) did not answer the initialize handshake within ${timeoutMs}ms${detail()}`
        ),
      timeoutMs
    )
    timer.unref?.()
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + String(chunk)).slice(-4000)
    })
    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk)
      for (const line of stdout.split('\n')) {
        try {
          const message = JSON.parse(line) as { id?: unknown; result?: unknown }
          if (message.id === 1 && message.result) return done(null)
          if (message.id === 1)
            return done(
              `Projects MCP (${command}) rejected initialize${detail()}`
            )
        } catch {
          // partial or non-JSON line
        }
      }
    })
    child.stdin?.on('error', () => {})
    child.on('error', (error) =>
      done(`Projects MCP (${command}) failed to start: ${error.message}`)
    )
    child.on('exit', (code, signal) =>
      done(
        `Projects MCP (${command}) exited before answering (${signal ? `signal ${signal}` : `code ${code}`})${detail()}`
      )
    )
    child.stdin?.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: '876-preflight', version: '0' },
        },
      }) + '\n'
    )
  })
}

export type PreflightCode =
  | 'harness-unavailable'
  | 'auth-required'
  | 'auth-check-failed'
  | 'invalid-model'
  | 'workspace-missing'
  | 'workspace-not-installed'
  | 'mcp-unavailable'
  | 'access-unsupported'
  | 'no-install'
  | 'no-healthy-route'
  | 'policy-refused'

export const PREFLIGHT_ERROR_CODES: Record<PreflightCode, string> = {
  'harness-unavailable': 'projects/harness-unavailable',
  'auth-required': 'projects/auth-required',
  'auth-check-failed': 'projects/auth-check-failed',
  'invalid-model': 'projects/invalid-model',
  'workspace-missing': 'projects/workspace-missing',
  'workspace-not-installed': 'projects/workspace-not-installed',
  'mcp-unavailable': 'projects/mcp-unavailable',
  'access-unsupported': 'projects/access-unsupported',
  'no-install': 'projects/no-install',
  'no-healthy-route': 'projects/no-healthy-route',
  'policy-refused': 'projects/execution-policy-refused',
}

export interface PreflightResult {
  ok: boolean
  code?: PreflightCode
  message?: string
  details?: Record<string, unknown>
  warning?: string
  /** True when the install's effective HOME/config lacks working 876 MCP tools. */
  mcpToolsMissing?: boolean
  /** The candidate the usage step picked, when it is not the one asked for. */
  chosen?: UsageCandidate
  /** `chose claude2 (agy* claude exhausted)` for the delegate result. */
  chose?: string
  harnessVersion?: string
}

/**
 * Documented CLI model aliases per harness (for example Claude Code's
 * `sonnet`, `opus`, `haiku`, and `fable` aliases for the latest model).
 */
export const HARNESS_MODEL_ALIASES: Partial<
  Record<HarnessId, Readonly<Record<string, string>>>
> = {
  // Each family alias is the highest version the seed binds to Claude Code,
  // so binding a new release moves the alias with it.
  claude: newestClaudeModelKeys(
    SEED_HARNESS_MODELS.filter(
      (binding) => binding.harnessKey === 'claude-code'
    ).map((binding) => binding.modelKey)
  ),
}

const CATALOG_ALIASES_BY_HARNESS: ReadonlyMap<
  HarnessId,
  ReadonlyMap<string, string>
> = (() => {
  const map = new Map<HarnessId, Map<string, string>>()
  const ensure = (id: HarnessId) => {
    let inner = map.get(id)
    if (!inner) {
      inner = new Map()
      map.set(id, inner)
    }
    return inner
  }
  for (const entry of deriveHarnessAliases()) {
    const launchId = entry.harnessKey
      ? CATALOG_LAUNCH_IDS[entry.harnessKey]
      : undefined
    if (launchId && entry.modelKey)
      ensure(launchId).set(entry.alias.toLowerCase(), entry.modelKey)
  }
  return map
})()

export { isValidModelToken }

/** Refusal when the tool's binary is not on PATH: its name, the binaries, and the profile source. */
export function missingToolMessage(harness: string): string {
  const id = launchHarnessId(harness) ?? harness
  const profile = HARNESS_LAUNCH_PROFILES[id as HarnessId]
  const name = harnessDisplayName(id)
  if (!profile) return `${name} is not on PATH.`
  return `${name} is not on PATH. Looked for ${profile.binaries.join(', ')}. ${profile.source}`
}

/** Sign-in command for a tool whose own check reports signed out. Tools with no check have none. */
export function harnessSignInCommand(harness: string): string | null {
  const id = launchHarnessId(harness) ?? harness
  if (!getHarnessAuthCheckCommand(id)) return null
  const bin = HARNESS_LAUNCH_PROFILES[id as HarnessId]?.binaries[0] ?? id
  if (id === 'claude') return `${bin} auth login`
  return `${bin} login`
}

/**
 * Resolves a harness's documented exact CLI model alias or catalog alias to a
 * concrete model identifier. Never substitutes a similar model.
 */
export function resolveHarnessModelAlias(
  harnessId: HarnessId,
  model: string
): string {
  const trimmed = model.trim()
  const lower = trimmed.toLowerCase()
  const docTarget = HARNESS_MODEL_ALIASES[harnessId]?.[lower]
  if (docTarget) return docTarget
  const scopedTarget = CATALOG_ALIASES_BY_HARNESS.get(harnessId)?.get(lower)
  if (scopedTarget) return scopedTarget
  return trimmed
}

export function getCatalogModelsForHarness(harnessId: HarnessId): string[] {
  const models = new Set<string>()
  const addBinding = (entry: (typeof SEED_HARNESS_MODELS)[number]) => {
    models.add(entry.rawModelIdentifier)
    if (Object.keys(entry.impliedOptions ?? {}).length === 0) {
      models.add(entry.modelKey)
    }
  }
  for (const [catalogKey, launchId] of Object.entries(CATALOG_LAUNCH_IDS)) {
    if (launchId === harnessId) {
      for (const entry of SEED_HARNESS_MODELS) {
        if (entry.harnessKey === catalogKey) addBinding(entry)
      }
    }
  }
  for (const entry of SEED_HARNESS_MODELS) {
    if (entry.harnessKey === harnessId) addBinding(entry)
  }
  return Array.from(models)
}

export function getHarnessModelListingProbe(
  harnessId: HarnessId
): { command: string[]; parser: HarnessModelProbeParser } | null {
  const launch = HARNESS_LAUNCH_PROFILES[harnessId]
  const modelsProbe = launch?.probes?.models
  if (!modelsProbe) return null
  return {
    command: [launch.binaries[0]!, ...modelsProbe.args],
    parser: modelsProbe.parser,
  }
}

export function getHarnessModelListingCommand(
  harnessId: HarnessId
): string[] | null {
  return getHarnessModelListingProbe(harnessId)?.command ?? null
}

const MODEL_CACHE_TTL_MS = 24 * 60 * 60 * 1000

export type ParsedModelProbe = {
  models: string[]
  /** The model the tool's list marks as the default, when it marks one. */
  defaultModel: string | null
}

/**
 * Parse a tool's model listing. `bullets` reads lines such as `* grok-4.7 (default)`
 * and `- grok-4.6`, and a `Default model:` line. Prose such as `You are logged in`
 * is not a model.
 */
export function parseModelProbe(
  output: string,
  parser: HarnessModelProbeParser = 'lines'
): ParsedModelProbe {
  const models = parseModelsOutput(output, parser)
  if (parser !== 'bullets') return { models, defaultModel: null }
  const clean = output.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
  let marked: string | null = null
  for (const rawLine of clean.split('\n')) {
    const line = rawLine.trim()
    const header = /^default model:\s*(\S+)/i.exec(line)
    if (header && isValidModelToken(header[1]!)) marked = header[1]!
    const bullet = /^[*•-]\s+(\S+)/.exec(line)
    if (bullet && /\(default\)/i.test(line)) {
      const token = bullet[1]!.replace(/[),]+$/, '')
      if (isValidModelToken(token)) marked = token
    }
  }
  const defaultModel =
    marked === null
      ? null
      : (models.find(
          (model) => model.toLowerCase() === marked!.toLowerCase()
        ) ?? null)
  return { models, defaultModel }
}

export function parseModelsOutput(
  output: string,
  parser: HarnessModelProbeParser = 'lines'
): string[] {
  const clean = output.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
  if (parser === 'bullets') {
    const models: string[] = []
    for (const rawLine of clean.split('\n')) {
      const line = rawLine.trim()
      const bullet = /^[*•-]\s+(\S+)/.exec(line)
      if (!bullet) continue
      const token = bullet[1]!.replace(/[),]+$/, '')
      if (isValidModelToken(token)) models.push(token)
    }
    return Array.from(new Set(models))
  }
  if (parser === 'json') {
    const trimmed = clean.trim()
    if (!trimmed) return []
    const tryParse = (raw: string): unknown => {
      try {
        return JSON.parse(raw)
      } catch {
        return undefined
      }
    }
    let parsed = tryParse(trimmed)
    if (parsed === undefined) {
      const start = trimmed.indexOf('{')
      const end = trimmed.lastIndexOf('}')
      if (start >= 0 && end > start) {
        parsed = tryParse(trimmed.slice(start, end + 1))
      }
    }
    if (!parsed || typeof parsed !== 'object') return []
    const modelsField = Array.isArray(parsed)
      ? parsed
      : (parsed as { models?: unknown }).models
    if (!Array.isArray(modelsField)) return []
    const slugs: string[] = []
    for (const entry of modelsField) {
      if (!entry || typeof entry !== 'object') continue
      const slug = (entry as { slug?: unknown }).slug
      if (typeof slug !== 'string') continue
      const token = slug.trim()
      if (isValidModelToken(token)) {
        slugs.push(token)
      }
    }
    return Array.from(new Set(slugs))
  }

  const models: string[] = []
  for (const rawLine of clean.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (
      line.startsWith('Fetching') ||
      line.startsWith('Available') ||
      line.startsWith('Loading') ||
      line.startsWith('Models:') ||
      line.startsWith('Error:') ||
      line.startsWith('Warning:')
    )
      continue
    const match = /^([a-zA-Z0-9_./:-]+)/.exec(line)
    if (match?.[1] && !match[1].startsWith('-') && !match[1].startsWith('/')) {
      models.push(match[1])
    }
  }
  return Array.from(new Set(models))
}

function candidateConfigFilesForDefaultModel(
  harnessId: HarnessId,
  homeDir: string,
  installEnv: Record<string, string>
): string[] {
  const effectiveHome = installEnv.HOME || homeDir
  if (harnessId === 'claude') {
    const claudeDir =
      installEnv.CLAUDE_CONFIG_DIR || join(effectiveHome, '.claude')
    return [join(claudeDir, 'settings.json')]
  }
  if (harnessId === 'codex') {
    const codexDir = installEnv.CODEX_HOME || join(effectiveHome, '.codex')
    return [join(codexDir, 'config.toml')]
  }
  if (harnessId === 'muse') {
    return [join(effectiveHome, '.config', 'muse', 'settings.json')]
  }
  if (harnessId === 'opencode') {
    return [
      join(effectiveHome, '.config', 'opencode', 'opencode.json'),
      join(effectiveHome, '.config', 'opencode', 'opencode.jsonc'),
    ]
  }
  if (harnessId === 'agy') {
    return [join(effectiveHome, '.gemini', 'settings.json')]
  }
  if (harnessId === 'command-code') {
    return [join(effectiveHome, '.commandcode', 'settings.json')]
  }
  return []
}

/**
 * Safely reads a harness's configured default model from its documented local
 * settings file, without touching token/credential files or guessed paths.
 */
export async function readConfiguredDefaultModel(
  harnessId: HarnessId,
  homeDir: string,
  installEnv: Record<string, string> = {}
): Promise<string | null> {
  const candidates = candidateConfigFilesForDefaultModel(
    harnessId,
    homeDir,
    installEnv
  )
  const keys = ['model', 'defaultModel']
  for (const file of candidates) {
    try {
      const raw = await readFile(file, 'utf8')
      let parsed: unknown
      if (file.endsWith('.toml')) {
        parsed = parseToml(raw)
      } else {
        const stripped = file.endsWith('.jsonc')
          ? raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
          : raw
        parsed = JSON.parse(stripped)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        continue
      const record = parsed as Record<string, unknown>
      for (const key of keys) {
        const value = record[key]
        if (typeof value !== 'string') continue
        const trimmed = value.trim()
        if (
          isValidModelToken(trimmed) &&
          checkSecretLookingEnv({ model: trimmed }).length === 0
        ) {
          return trimmed
        }
      }
    } catch {
      // Unreadable or malformed config file is ignored.
    }
  }
  return null
}

function candidateLoginFiles(
  harnessId: HarnessId,
  homeDir: string,
  installEnv: Record<string, string>
): string[] {
  const effectiveHome = installEnv.HOME || homeDir
  if (harnessId === 'claude') {
    const claudeDir =
      installEnv.CLAUDE_CONFIG_DIR || join(effectiveHome, '.claude')
    return [join(claudeDir, '.credentials.json')]
  }
  if (harnessId === 'codex') {
    const codexDir = installEnv.CODEX_HOME || join(effectiveHome, '.codex')
    return [join(codexDir, 'auth.json')]
  }
  if (harnessId === 'agy') {
    const geminiDir = join(effectiveHome, '.gemini')
    return [
      join(geminiDir, 'oauth_creds.json'),
      join(geminiDir, 'google_accounts.json'),
    ]
  }
  if (harnessId === 'opencode') {
    return [join(effectiveHome, '.local', 'share', 'opencode', 'auth.json')]
  }
  if (harnessId === 'cline') {
    return [join(effectiveHome, '.cline', 'data', 'settings', 'providers.json')]
  }
  if (harnessId === 'command-code') {
    return [join(effectiveHome, '.commandcode', 'auth.json')]
  }
  if (harnessId === 'muse') {
    return [join(effectiveHome, '.config', 'muse', 'auth.json')]
  }
  return []
}

/**
 * Computes a non-secret login fingerprint from credential file stat metadata
 * (mtime and size) for the harness and account environment.
 */
export async function computeHarnessLoginFingerprint(
  harnessId: HarnessId,
  homeDir: string,
  installEnv: Record<string, string> = {}
): Promise<string | null> {
  const files = Array.from(
    new Set(candidateLoginFiles(harnessId, homeDir, installEnv))
  )
  const parts: string[] = []
  for (let i = 0; i < files.length; i++) {
    try {
      const info = await stat(files[i]!)
      if (info.isFile()) {
        parts.push(`${i}:${Math.floor(info.mtimeMs)}:${info.size}`)
      }
    } catch {
      // Missing credential file
    }
  }
  if (parts.length === 0) return null
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16)
}

export function resolveModelCacheAccountKey(
  harnessId: HarnessId,
  account: string | undefined,
  homeDir: string,
  installEnv: Record<string, string> = {}
): string {
  const scopedDir =
    (harnessId === 'claude' ? installEnv.CLAUDE_CONFIG_DIR : undefined) ||
    (harnessId === 'codex' ? installEnv.CODEX_HOME : undefined) ||
    installEnv.HOME
  if (scopedDir && resolve(scopedDir) !== resolve(homeDir)) {
    return createHash('sha256')
      .update(resolve(scopedDir))
      .digest('hex')
      .slice(0, 12)
  }
  if (account && account.trim() && account.trim() !== harnessId) {
    const clean = account.trim()
    return /^[A-Za-z0-9_.-]+$/.test(clean)
      ? clean
      : createHash('sha256').update(clean).digest('hex').slice(0, 12)
  }
  return 'default'
}

function getModelCacheFilePath(
  harnessId: HarnessId,
  account: string | undefined,
  homeDir: string,
  installEnv: Record<string, string> = {}
): string {
  const accountKey = resolveModelCacheAccountKey(
    harnessId,
    account,
    homeDir,
    installEnv
  )
  return join(
    homeDir,
    '.876',
    'cache',
    `models-${harnessId}-${accountKey}.json`
  )
}

interface ModelCacheRecord {
  cachedAt?: number
  harness?: string
  account?: string
  harnessVersion?: string | null
  loginFingerprint?: string | null
  models?: string[]
  launchedModels?: string[]
  defaultModel?: string | null
}

export interface ResolveHarnessModelsOptions {
  forceRefresh?: boolean
  expectedModel?: string
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
}

async function probeHarnessModels(
  listingProbe: { command: string[]; parser: HarnessModelProbeParser },
  host: HostEnvironment,
  installEnv: Record<string, string>
): Promise<ParsedModelProbe | null> {
  try {
    const output = await new Promise<string | null>((resolvePromise) => {
      let stdout = ''
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          try {
            child.kill('SIGKILL')
          } catch {}
          resolvePromise(null)
        }
      }, 5000)
      timer.unref?.()

      const path = [
        ...host.pathDirs,
        ...(process.env.PATH?.split(host.pathSeparator) ?? []),
      ]
        .filter(Boolean)
        .join(host.pathSeparator)

      const child = nodeSpawn(
        listingProbe.command[0]!,
        listingProbe.command.slice(1),
        {
          env: { ...process.env, PATH: path, ...installEnv },
          stdio: ['ignore', 'pipe', 'ignore'],
        }
      )

      child.stdout?.on('data', (d) => {
        stdout += String(d)
      })
      child.on('error', () => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolvePromise(null)
        }
      })
      child.on('exit', (code) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolvePromise(code === 0 ? stdout : null)
        }
      })
    })
    if (!output) return null
    return parseModelProbe(output, listingProbe.parser)
  } catch {
    return null
  }
}

export async function resolveHarnessModels(
  harnessId: HarnessId,
  account: string | undefined,
  host: HostEnvironment,
  customRunner?: (
    harnessId: HarnessId,
    account?: string
  ) => Promise<string[] | null>,
  /** The install's env (for example HOME for a second agy account); the listing must see the same account. */
  installEnv: Record<string, string> = {},
  options: ResolveHarnessModelsOptions = {}
): Promise<string[] | null> {
  const accountKey = resolveModelCacheAccountKey(
    harnessId,
    account,
    host.homeDir,
    installEnv
  )
  const cacheFile = getModelCacheFilePath(
    harnessId,
    account,
    host.homeDir,
    installEnv
  )
  const loginFingerprint = await computeHarnessLoginFingerprint(
    harnessId,
    host.homeDir,
    installEnv
  )

  let cachedData: ModelCacheRecord | null = null
  try {
    const cachedRaw = await readFile(cacheFile, 'utf8')
    const parsed = JSON.parse(cachedRaw)
    if (parsed && typeof parsed === 'object') {
      cachedData = parsed as ModelCacheRecord
    }
  } catch {
    // Cache miss or unreadable
  }

  let currentVersion: string | null | undefined = options.harnessVersion
  const resolveVersion = async (): Promise<string | null> => {
    if (currentVersion !== undefined) return currentVersion
    const probe = options.probeVersion ?? probeHarnessVersion
    currentVersion = await probe(harnessId, host)
    return currentVersion
  }

  if (cachedData && !options.forceRefresh) {
    const hasFreshTtl =
      typeof cachedData.cachedAt === 'number' &&
      Date.now() - cachedData.cachedAt < MODEL_CACHE_TTL_MS
    const hasModels =
      Array.isArray(cachedData.models) && cachedData.models.length > 0
    const versionMatches =
      (cachedData.harnessVersion ?? null) === (await resolveVersion())
    const hasLoginKey = Object.hasOwn(cachedData, 'loginFingerprint')
    const loginMatches = !hasLoginKey
      ? loginFingerprint === null
      : (cachedData.loginFingerprint ?? null) === loginFingerprint
    const harnessMatches =
      !cachedData.harness || cachedData.harness === harnessId
    const accountMatches =
      !cachedData.account || cachedData.account === accountKey

    if (
      hasFreshTtl &&
      hasModels &&
      versionMatches &&
      loginMatches &&
      harnessMatches &&
      accountMatches
    ) {
      const merged = Array.from(
        new Set([
          ...cachedData.models!,
          ...(Array.isArray(cachedData.launchedModels)
            ? cachedData.launchedModels.filter(isValidModelToken)
            : []),
          ...getCatalogModelsForHarness(harnessId),
        ])
      )
      if (!options.expectedModel) {
        return merged
      }
      const expectedLower = options.expectedModel.trim().toLowerCase()
      const aliasLower = resolveHarnessModelAlias(
        harnessId,
        options.expectedModel
      ).toLowerCase()
      const found = merged.some((m) => {
        const lower = m.toLowerCase()
        return lower === expectedLower || lower === aliasLower
      })
      if (found) {
        return merged
      }
      // Cache miss on unknown expectedModel: fall through to refresh once.
    }
  }

  const versionForWrite = await resolveVersion()
  const preservedLaunched =
    cachedData &&
    Array.isArray(cachedData.launchedModels) &&
    (cachedData.harnessVersion ?? null) === versionForWrite &&
    (cachedData.loginFingerprint ?? null) === loginFingerprint
      ? cachedData.launchedModels.filter(isValidModelToken)
      : []

  const listingProbe = getHarnessModelListingProbe(harnessId)
  const hasProbe = Boolean(customRunner || listingProbe)
  let discovered: string[] | null = null
  let discoveredDefault: string | null = null
  if (customRunner) {
    try {
      const raw = await customRunner(harnessId, account)
      discovered = raw
        ? raw.map((m) => m.trim()).filter(isValidModelToken)
        : null
    } catch {
      discovered = null
    }
  } else if (listingProbe) {
    const probed = await probeHarnessModels(listingProbe, host, installEnv)
    discovered = probed?.models ?? null
    discoveredDefault = probed?.defaultModel ?? null
  }
  const defaultModel =
    discoveredDefault ??
    (typeof cachedData?.defaultModel === 'string' &&
    isValidModelToken(cachedData.defaultModel)
      ? cachedData.defaultModel
      : null)

  const models = new Set<string>()
  let probeDiscoveredCount = 0
  if (discovered) {
    for (const m of discovered) {
      models.add(m)
      probeDiscoveredCount++
    }
  }

  if (!hasProbe || probeDiscoveredCount === 0) {
    const configuredDefault = await readConfiguredDefaultModel(
      harnessId,
      host.homeDir,
      installEnv
    )
    if (configuredDefault) {
      models.add(configuredDefault)
    }
  }

  for (const lm of preservedLaunched) {
    models.add(lm)
  }

  // Also merge catalog models in the same single path
  const catalogModels = getCatalogModelsForHarness(harnessId)
  for (const cm of catalogModels) {
    models.add(cm)
  }

  if (models.size === 0) {
    return null
  }

  const modelList = Array.from(models)
  if (!hasProbe || probeDiscoveredCount > 0 || preservedLaunched.length > 0) {
    try {
      await mkdir(dirname(cacheFile), { recursive: true, mode: 0o700 })
      await writeFile(
        cacheFile,
        JSON.stringify(
          {
            cachedAt: Date.now(),
            harness: harnessId,
            account: accountKey,
            harnessVersion: versionForWrite,
            loginFingerprint,
            models: modelList,
            ...(defaultModel ? { defaultModel } : {}),
            ...(preservedLaunched.length > 0
              ? { launchedModels: preservedLaunched }
              : {}),
          },
          null,
          2
        ),
        { mode: 0o600 }
      )
    } catch {
      // Cache write error should not fail preflight
    }
  }

  return modelList
}

/** The default marked on the tool's cached model list, if the list marked one. */
export async function readHarnessDefaultModel(
  harnessId: HarnessId,
  account: string | undefined,
  host: HostEnvironment,
  installEnv: Record<string, string> = {}
): Promise<string | null> {
  try {
    const parsed = JSON.parse(
      await readFile(
        getModelCacheFilePath(harnessId, account, host.homeDir, installEnv),
        'utf8'
      )
    ) as ModelCacheRecord
    return typeof parsed.defaultModel === 'string' &&
      isValidModelToken(parsed.defaultModel)
      ? parsed.defaultModel
      : null
  } catch {
    return null
  }
}

/**
 * Records a model in the harness model cache after evidence of a successful
 * model turn or clean exit.
 */
export async function recordLaunchedHarnessModel(options: {
  harness: HarnessId
  model: string
  account?: string
  host: HostEnvironment
  installEnv?: Record<string, string>
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
}): Promise<void> {
  const trimmed = options.model.trim()
  if (!isValidModelToken(trimmed) || trimmed === 'default') return
  const installEnv = options.installEnv ?? {}
  const accountKey = resolveModelCacheAccountKey(
    options.harness,
    options.account,
    options.host.homeDir,
    installEnv
  )
  const cacheFile = getModelCacheFilePath(
    options.harness,
    options.account,
    options.host.homeDir,
    installEnv
  )
  let existing: ModelCacheRecord = {}
  try {
    const raw = await readFile(cacheFile, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      existing = parsed as ModelCacheRecord
    }
  } catch {
    // No existing cache file
  }
  const loginFingerprint = await computeHarnessLoginFingerprint(
    options.harness,
    options.host.homeDir,
    installEnv
  )
  const resolved = resolveHarnessModelAlias(options.harness, trimmed)
  const toRecord = resolved !== trimmed ? [trimmed, resolved] : [trimmed]
  const launchedModels = Array.from(
    new Set([
      ...(Array.isArray(existing.launchedModels)
        ? existing.launchedModels.filter(isValidModelToken)
        : []),
      ...toRecord,
    ])
  )
  const models = Array.from(
    new Set([
      ...(Array.isArray(existing.models)
        ? existing.models.filter(isValidModelToken)
        : []),
      ...toRecord,
    ])
  )
  const harnessVersion =
    options.harnessVersion !== undefined
      ? options.harnessVersion
      : Object.hasOwn(existing, 'harnessVersion')
        ? (existing.harnessVersion ?? null)
        : await (options.probeVersion ?? probeHarnessVersion)(
            options.harness,
            options.host
          )
  try {
    await mkdir(dirname(cacheFile), { recursive: true, mode: 0o700 })
    await writeFile(
      cacheFile,
      JSON.stringify(
        {
          cachedAt:
            typeof existing.cachedAt === 'number'
              ? existing.cachedAt
              : Date.now(),
          harness: options.harness,
          account: accountKey,
          harnessVersion,
          loginFingerprint,
          models,
          launchedModels,
        },
        null,
        2
      ),
      { mode: 0o600 }
    )
  } catch {
    // Ignore cache write errors
  }
}

async function runConfiguredAuthCheck(
  command: string[],
  host: HostEnvironment,
  env: Record<string, string>
): Promise<{ ok: boolean; detail?: string }> {
  return new Promise((resolve) => {
    let output = ''
    let done = false
    const finish = (ok: boolean, detail?: string) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ ok, ...(detail ? { detail } : {}) })
    }
    let child: ReturnType<typeof nodeSpawn> | undefined
    const timer = setTimeout(() => {
      finish(false, 'Authentication check timed out.')
      try {
        child?.kill('SIGKILL')
      } catch {}
    }, 10_000)
    timer.unref?.()
    const path = [
      ...(env.PATH?.split(host.pathSeparator) ?? []),
      ...host.pathDirs,
      ...(process.env.PATH?.split(host.pathSeparator) ?? []),
    ]
      .filter(Boolean)
      .join(host.pathSeparator)
    try {
      child = spawnHarnessProcess(command[0]!, command.slice(1), {
        env: { ...process.env, ...env, PATH: path },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish(false, error instanceof Error ? error.message : String(error))
      return
    }
    const capture = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-4000)
    }
    child.stdout?.on('data', capture)
    child.stderr?.on('data', capture)
    child.on('error', (error) => finish(false, error.message))
    child.on('close', (code) =>
      finish(
        code === 0,
        code === 0
          ? undefined
          : output.trim() ||
              (code === null
                ? 'Authentication check ended without an exit status.'
                : `Authentication check exited with code ${code}.`)
      )
    )
  })
}

function configuredAuthFailure(
  route: InstallRoute,
  routeName: string,
  result: { ok: boolean; detail?: string }
): PreflightResult | null {
  if (result.ok) return null
  const detail = redactSecrets(
    result.detail ?? 'No diagnostic output.',
    Object.values(route.env ?? {})
  )
    .slice(-500)
    .replace(/\s+/g, ' ')
    .trim()
  const parsed = parseHarnessEnd({
    exitCode: 1,
    signal: null,
    tail: detail,
    launch: { harness: route.harness, model: route.model },
  })
  if (parsed.class === 'auth') {
    const signIn = harnessSignInCommand(route.harness)
    const message =
      signIn && !parsed.evidence.includes(signIn)
        ? `${parsed.evidence.replace(/[\s.]+$/, '')}. Run ${signIn}.`
        : parsed.evidence
    return {
      ok: false,
      code: 'auth-required',
      message,
      details: { route: routeName, harness: route.harness },
    }
  }
  if (parsed.class === 'model')
    return {
      ok: false,
      code: 'invalid-model',
      message: parsed.evidence,
      details: { route: routeName, harness: route.harness, model: route.model },
    }
  return {
    ok: false,
    code: 'auth-check-failed',
    message: `Configured authentication check for ${routeName} did not pass: ${detail} No worker was launched.`,
    details: { route: routeName, harness: route.harness },
  }
}

export interface RunPreflightOptions {
  headless?: boolean
  route: InstallRoute
  routeName?: string
  /** The machine's label, named in a signed-out failure. */
  machineLabel?: string
  cwd?: string
  env?: HostEnvironment
  /**
   * The eligibility step, which runs before the usage step: the candidates the
   * project's execution rules are asked about. Candidates a rule refuses never
   * reach the usage step; a refusal names the rule, never a quota.
   */
  eligibility?: {
    candidates: EligibilityCandidate[]
    check: EligibilityCheck
  }
  /**
   * The usage step: candidates in order of preference (an explicit target has
   * one) and the ledger that supplies quota observations.
   */
  usage?: {
    candidates: UsageCandidate[]
    deps: UsageStepDeps
  }
  now?: number
  /** Overrides root detection (tests). */
  isRoot?: boolean
  /**
   * Runs the harness with the headless trusted flag and the env the daemon
   * would give it, failing when that launch would be refused. The doctor
   * sets it; the daemon's own launches skip the extra process.
   */
  probeHeadlessLaunch?: boolean
  skipMcp?: boolean
  /** Skips workspace-not-installed when an isolated worktree will be provisioned after preflight. */
  skipWorkspaceInstallCheck?: boolean
  /** Standalone availability check; launch callers continue through all checks. */
  usageOnly?: boolean
  probes?: {
    probeVersion?: ProbeVersionFn
    probeMcp?: ProbeMcpFn
    probeLaunch?: ProbeHeadlessLaunchFn
    listModels?: (
      harnessId: HarnessId,
      account?: string
    ) => Promise<string[] | null>
    runAuthCheck?: (
      command: string[],
      env: Record<string, string>
    ) => Promise<{ ok: boolean; detail?: string }>
    checkWorkspace?: (cwd: string) => {
      exists: boolean
      hasPackageJson: boolean
      hasNodeModules: boolean
    }
  }
}

/**
 * Validates that `model` is a single non-empty non-flag value for `harness`,
 * resolves documented exact CLI/catalog aliases, checks discovered/cached/catalog
 * models (refreshing the cache once on a miss), and returns a warning rather than
 * failing when the model is unknown.
 */
export async function validateHarnessModel(options: {
  harness: HarnessId
  model: string
  effort?: string
  account?: string
  host: HostEnvironment
  installEnv?: Record<string, string>
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
  listModels?: (
    harnessId: HarnessId,
    account?: string
  ) => Promise<string[] | null>
}): Promise<
  | { ok: true; resolvedModel: string; warning?: string }
  | {
      ok: false
      code: 'invalid-model'
      message: string
      details: Record<string, unknown>
    }
> {
  const trimmed = options.model.trim()
  if (!isValidModelToken(trimmed)) {
    return {
      ok: false,
      code: 'invalid-model',
      message: `Invalid model "${options.model}" for ${options.harness}: model must be a single non-empty value and must not start with "-".`,
      details: {
        harness: options.harness,
        model: options.model,
      },
    }
  }
  const resolvedModel = resolveHarnessModelAlias(options.harness, trimmed)
  const effort = options.effort?.trim()
  const effortModel =
    effort &&
    isValidModelToken(effort) &&
    HARNESS_LAUNCH_PROFILES[options.harness]?.effortInModelId &&
    !resolvedModel.toLowerCase().endsWith(`-${effort.toLowerCase()}`)
      ? `${resolvedModel}-${effort}`
      : undefined
  const availableModels = await resolveHarnessModels(
    options.harness,
    options.account,
    options.host,
    options.listModels,
    options.installEnv ?? {},
    {
      expectedModel: effortModel ?? resolvedModel,
      ...(options.harnessVersion !== undefined
        ? { harnessVersion: options.harnessVersion }
        : {}),
      ...(options.probeVersion ? { probeVersion: options.probeVersion } : {}),
    }
  )
  const resolvedLower = resolvedModel.toLowerCase()
  const trimmedLower = trimmed.toLowerCase()
  const effortLower = effortModel?.toLowerCase()
  const matches = Boolean(
    availableModels?.some((m) => {
      const lower = m.toLowerCase()
      return (
        lower === resolvedLower ||
        lower === trimmedLower ||
        lower === effortLower
      )
    })
  )
  if (!matches) {
    const knownText =
      availableModels && availableModels.length > 0
        ? ` (known: ${availableModels.join(', ')})`
        : ''
    return {
      ok: true,
      resolvedModel,
      warning: `Warning: model "${trimmed}" is not in the known models for ${options.harness}${knownText}; launching anyway.`,
    }
  }
  return { ok: true, resolvedModel }
}

export async function runPreflight(
  options: RunPreflightOptions
): Promise<PreflightResult> {
  let route = options.route
  let routeName = options.routeName ?? route.harness
  const cwd = options.cwd ?? process.cwd()
  const host = options.env ?? hostEnvironmentFromProcess()
  const probes = options.probes ?? {}
  const warnings: string[] = []
  const openingModel = launchModel(route)
  if (
    route.runtime !== 't3' &&
    openingModel.check !== null &&
    !isValidModelToken(openingModel.check)
  ) {
    return {
      ok: false,
      code: 'invalid-model',
      message: `Invalid model "${route.model}" for ${route.harness}: model must be a single non-empty value and must not start with "-".`,
      details: {
        harness: route.harness,
        model: route.model,
      },
    }
  }

  // 1. Workspace check; a T3 thread works in its own environment.
  const workspaceFailure = (): PreflightResult | null => {
    if (probes.checkWorkspace) {
      const ws = probes.checkWorkspace(cwd)
      if (!ws.exists) {
        return {
          ok: false,
          code: 'workspace-missing',
          message: `Working directory ${cwd} does not exist.`,
          details: { cwd },
        }
      }
      if (
        !options.skipWorkspaceInstallCheck &&
        ws.hasPackageJson &&
        !ws.hasNodeModules
      ) {
        return {
          ok: false,
          code: 'workspace-not-installed',
          message: `${cwd} has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.`,
          details: { cwd },
        }
      }
    } else {
      if (!existsSync(cwd)) {
        return {
          ok: false,
          code: 'workspace-missing',
          message: `Working directory ${cwd} does not exist.`,
          details: { cwd },
        }
      }
      const hasPackageJson = existsSync(join(cwd, 'package.json'))
      const hasNodeModules = existsSync(join(cwd, 'node_modules'))
      if (
        !options.skipWorkspaceInstallCheck &&
        hasPackageJson &&
        !hasNodeModules
      ) {
        return {
          ok: false,
          code: 'workspace-not-installed',
          message: `${cwd} has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.`,
          details: { cwd },
        }
      }
    }
    return null
  }
  if (route.runtime !== 't3' && !options.usageOnly) {
    const failure = workspaceFailure()
    if (failure) return failure
  }

  // 2. Eligibility: may this route work on this Brief at all?
  let usageCandidates = options.usage?.candidates
  if (options.eligibility) {
    const eligibility = await runEligibilityStep(
      options.eligibility.candidates,
      options.eligibility.check
    )
    if (!eligibility.ok)
      return {
        ok: false,
        code: 'policy-refused',
        message: eligibility.message,
        details: eligibility.details,
      }
    const allowed = new Set(eligibility.eligible.map((entry) => entry.name))
    usageCandidates = usageCandidates?.filter((entry) =>
      allowed.has(entry.name)
    )
    if (!allowed.has(routeName)) {
      const next = usageCandidates?.[0] ?? eligibility.eligible[0]!
      route = next.route
      routeName = next.name
    }
  }

  // 3. Usage only ranks permitted candidates.
  let chose: string | undefined
  if (options.usage && usageCandidates?.length) {
    const eligible = new Map(
      options.eligibility?.candidates.map((candidate) => [
        candidate.name,
        candidate.accountRef,
      ])
    )
    const usage = await runUsageStep(
      {
        candidates: usageCandidates.map((candidate) => ({
          ...candidate,
          accountRef:
            candidate.accountRef ?? eligible.get(candidate.name) ?? undefined,
        })),
      },
      options.usage.deps
    )
    route = usage.chosen.route
    routeName = usage.chosen.name
    if (usage.chose) chose = usage.chose
    if (usage.warning) warnings.push(usage.warning)
  }
  const withUsage = (result: PreflightResult): PreflightResult => ({
    ...result,
    ...(routeName !== (options.routeName ?? options.route.harness)
      ? { chosen: { name: routeName, route } }
      : {}),
    ...(chose ? { chose } : {}),
    ...(warnings.length
      ? { warning: [result.warning, ...warnings].filter(Boolean).join(' ') }
      : {}),
  })
  if (options.usageOnly) {
    if (route.runtime !== 't3') {
      const decision = launchModel(route)
      if (decision.check !== null) {
        const modelCheck = await validateHarnessModel({
          harness: route.harness as HarnessId,
          model: decision.check,
          effort: route.effort,
          account: route.account,
          host,
          installEnv: route.env ?? {},
          listModels: probes.listModels,
          probeVersion: probes.probeVersion,
        })
        if (!modelCheck.ok) return modelCheck
        if (modelCheck.warning) warnings.push(modelCheck.warning)
      }
    }
    return withUsage({ ok: true })
  }
  // T3 routes launch no local harness; T3 credentials are checked at launch.
  if (route.runtime === 't3') return withUsage({ ok: true })
  if (options.route.runtime === 't3') {
    // The step moved a T3 request onto a local route: its workspace matters now.
    const failure = workspaceFailure()
    if (failure) return failure
  }

  // 4. Access mode and route environment checks
  if (route.env?.HOME && !existsSync(route.env.HOME)) {
    return {
      ok: false,
      code: 'workspace-missing',
      message: `Route ${routeName} sets HOME=${route.env.HOME}, which does not exist.`,
      details: { route: routeName, home: route.env.HOME },
    }
  }
  const accessMode = route.access ?? 'standard'
  if (!options.headless && accessMode === 'trusted') {
    if (!HARNESS_LAUNCH_PROFILES[route.harness]?.fullAccessFlags.length) {
      const detail = `${route.harness} cannot represent trusted access`
      return {
        ok: false,
        code: 'access-unsupported',
        message: `Route ${routeName} needs ${accessMode} access, which ${route.harness} cannot provide here (${detail}). Choose another route or access mode.`,
        details: {
          route: routeName,
          access: accessMode,
          harness: route.harness,
          detail,
        },
      }
    }
  }

  const rootFailure = rootSandboxFailure(route, routeName, options.isRoot)
  if (rootFailure) {
    return {
      ok: false,
      code: 'access-unsupported',
      message: rootFailure,
      details: {
        route: routeName,
        harness: route.harness,
        setting: 'rootSandbox',
      },
    }
  }

  // 5. Harness availability check
  const probeVersion = probes.probeVersion ?? probeHarnessVersion
  const harnessVersion = await probeVersion(
    route.harness as HarnessId,
    host,
    route.env
  )
  if (harnessVersion === null) {
    const detail = 'binary not found or exited with failure'
    return {
      ok: false,
      code: 'harness-unavailable',
      message: `${route.harness} is not installed or did not start (${detail}). Install it or choose another route.`,
      details: { harness: route.harness, detail },
    }
  }

  if (
    route.access !== 'standard' &&
    options.probeHeadlessLaunch &&
    HARNESS_LAUNCH_PROFILES[route.harness]?.fullAccessFlags.length
  ) {
    const refusal = await (probes.probeLaunch ?? probeHeadlessLaunch)(
      route,
      host,
      options.isRoot ?? runningAsRoot()
    )
    if (refusal) {
      return {
        ok: false,
        code: 'access-unsupported',
        message: `Headless launch of ${routeName} would fail: ${refusal}`,
        details: { route: routeName, harness: route.harness },
      }
    }
  }

  // 6. A configured auth check is a required route precondition. An
  // unknown/failed command must not be mistaken for confirmed credentials.
  if (route.authCheck && route.authCheck.length > 0) {
    const installEnv = route.env ?? {}
    const check =
      probes.runAuthCheck ??
      ((command, env) => runConfiguredAuthCheck(command, host, env))
    const authResult = await Promise.resolve()
      .then(() => check(route.authCheck!, installEnv))
      .catch((error: unknown) => ({
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      }))
    const failure = configuredAuthFailure(route, routeName, authResult)
    if (failure) return failure
  }

  // 7. Model validation check. A named tool with no model is not checked.
  const decision = launchModel(route)
  if (decision.check !== null) {
    const modelCheck = await validateHarnessModel({
      harness: route.harness as HarnessId,
      model: decision.check,
      effort: route.effort,
      account: route.account,
      host,
      installEnv: route.env ?? {},
      harnessVersion,
      listModels: probes.listModels,
    })
    if (!modelCheck.ok) {
      return modelCheck
    }
    if (modelCheck.warning) {
      warnings.push(modelCheck.warning)
    }
  }

  // 8. MCP server availability check
  if (
    !options.skipMcp &&
    HARNESS_LAUNCH_PROFILES[route.harness as HarnessId]?.mcp
  ) {
    const probeMcp = probes.probeMcp ?? probeProjectsMcp
    const mcpError = await probeMcp(host)
    if (mcpError) {
      return {
        ok: false,
        code: 'mcp-unavailable',
        message: `The 876 MCP server does not start for ${route.harness} in ${cwd} (${mcpError}). Run eight76 doctor and fix what it reports.`,
        details: {
          harness: route.harness,
          cwd,
          detail: mcpError,
        },
      }
    }
  }

  const mcpTools = await ensureInstallMcpTools(route, cwd, host)
  if (mcpTools.warning) warnings.push(mcpTools.warning)
  if (mcpTools.registeredAt)
    warnings.push(
      `Registered the 876 MCP server for ${route.harness} in ${mcpTools.registeredAt}.`
    )

  return withUsage({
    ok: true,
    harnessVersion,
    ...(mcpTools.status === 'missing' || mcpTools.status === 'broken'
      ? { mcpToolsMissing: true }
      : {}),
  })
}

export type InstallMcpToolsStatus =
  'registered' | 'missing' | 'broken' | 'unknown' | 'unsupported'

export type InstallMcpToolsResult = {
  status: InstallMcpToolsStatus
  warning: string | null
  configPaths: string[]
  effectiveHome: string
}

function claudeTextHas876Mcp(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const hasInMap = (map: unknown): boolean => {
      if (!map || typeof map !== 'object' || Array.isArray(map)) return false
      for (const [key, value] of Object.entries(
        map as Record<string, unknown>
      )) {
        if (!/876[-_ ]?projects/i.test(key)) continue
        if (
          value &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          (value as { enabled?: unknown; disabled?: unknown }).enabled !==
            false &&
          (value as { enabled?: unknown; disabled?: unknown }).disabled !== true
        ) {
          return true
        }
      }
      return false
    }
    if (hasInMap(parsed.mcpServers)) return true
    if (
      parsed.projects &&
      typeof parsed.projects === 'object' &&
      !Array.isArray(parsed.projects)
    ) {
      for (const proj of Object.values(
        parsed.projects as Record<string, unknown>
      )) {
        if (
          proj &&
          typeof proj === 'object' &&
          hasInMap((proj as Record<string, unknown>).mcpServers)
        ) {
          return true
        }
      }
    }
  } catch {
    return /876[-_ ]?projects/i.test(text)
  }
  return false
}

/**
 * Inspects the harness MCP configuration that a launch route will actually
 * see at runtime (honoring custom `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`,
 * and project `.mcp.json` for Claude). Reports when 876 MCP tools are missing
 * or broken so the launcher can warn and inline the Brief text in the prompt.
 */
export async function checkInstallMcpTools(
  route: { harness: HarnessId | string; env?: Record<string, string> },
  cwd: string,
  host: HostEnvironment
): Promise<InstallMcpToolsResult> {
  const harness = route.harness as HarnessId
  const effectiveHome = route.env?.HOME || host.homeDir
  const launchProfile = HARNESS_LAUNCH_PROFILES[harness]
  if (!launchProfile?.mcp) {
    return {
      status: 'unsupported',
      warning: null,
      configPaths: [],
      effectiveHome,
    }
  }
  const hasCustomHome = Boolean(
    route.env?.HOME && resolve(route.env.HOME) !== resolve(host.homeDir)
  )
  let files: string[]
  let configDir: string
  if (harness === 'claude') {
    const dir =
      route.env?.CLAUDE_CONFIG_DIR ??
      (route.env?.HOME
        ? join(effectiveHome, '.claude')
        : (process.env.CLAUDE_CONFIG_DIR ?? join(effectiveHome, '.claude')))
    configDir = dir
    files = [
      join(dir, '.claude.json'),
      ...(basename(dir) === '.claude'
        ? [join(dirname(dir), '.claude.json')]
        : []),
      join(cwd, '.mcp.json'),
    ]
  } else if (harness === 'codex') {
    const dir =
      route.env?.CODEX_HOME ??
      (route.env?.HOME
        ? join(effectiveHome, '.codex')
        : (process.env.CODEX_HOME ?? join(effectiveHome, '.codex')))
    configDir = dir
    files = [join(dir, 'config.toml')]
  } else {
    files = harnessConfigPaths({ ...host, homeDir: effectiveHome }, harness)
    configDir = files[0] ? dirname(files[0]) : effectiveHome
  }
  // A profile that names its own config directory is judged only when that directory exists.
  const namedConfigDir = Boolean(
    route.env?.CLAUDE_CONFIG_DIR || route.env?.CODEX_HOME
  )
  const homeInstall =
    !namedConfigDir &&
    files.some((file) => {
      const resolvedFile = resolve(file)
      const resolvedHome = resolve(effectiveHome)
      return (
        resolvedFile === resolvedHome ||
        resolvedFile.startsWith(resolvedHome + '/')
      )
    })

  let sawAnyFile = false
  let brokenPath: string | null = null
  for (const file of files) {
    const text = await readFile(file, 'utf8').catch(() => null)
    if (text === null) continue
    sawAnyFile = true
    const state = registrationStatus(text, harness)
    if (state === 'registered') {
      return {
        status: 'registered',
        warning: null,
        configPaths: files,
        effectiveHome,
      }
    }
    if (
      harness === 'claude' &&
      state === 'missing' &&
      claudeTextHas876Mcp(text)
    ) {
      return {
        status: 'registered',
        warning: null,
        configPaths: files,
        effectiveHome,
      }
    }
    if (state === 'broken' && !brokenPath) brokenPath = file
  }

  if (brokenPath) {
    return {
      status: 'broken',
      warning: `Warning: 876 MCP server registered in ${brokenPath} for ${harness} cannot launch; the worker may run without 876 tools. Run eight76 setup with HOME=${effectiveHome}.`,
      configPaths: files,
      effectiveHome,
    }
  }

  const canJudge =
    hasCustomHome || sawAnyFile || existsSync(configDir) || homeInstall
  if (!canJudge) {
    return {
      status: 'unknown',
      warning: null,
      configPaths: files,
      effectiveHome,
    }
  }

  return {
    status: 'missing',
    warning: `Warning: no 876 MCP server is registered for ${harness} in ${files.join(' or ')}, so a ${harness} worker with this route will run without 876 tools. Run eight76 setup with HOME=${effectiveHome}.`,
    configPaths: files,
    effectiveHome,
  }
}

/**
 * Checks the install's 876 MCP registration and, when it is missing, registers
 * the server in the install's own config file (its config directory, never the
 * project's `.mcp.json`), then checks again. A worker on a newly mapped install
 * then starts with the 876 tools instead of running invisible to Projects.
 */
export async function ensureInstallMcpTools(
  route: { harness: HarnessId | string; env?: Record<string, string> },
  cwd: string,
  host: HostEnvironment,
  register: (
    harness: HarnessId,
    path: string
  ) => Promise<{ action: string; detail?: string }> = async (harness, path) =>
    (await import('../sync.js')).registerMcpAt(harness, path)
): Promise<InstallMcpToolsResult & { registeredAt?: string }> {
  const checked = await checkInstallMcpTools(route, cwd, host)
  if (checked.status !== 'missing') return checked
  const homeRoot = resolve(checked.effectiveHome)
  const target = checked.configPaths.find((path) => {
    const resolvedPath = resolve(path)
    if (basename(resolvedPath) === '.mcp.json') return false
    if (resolvedPath === resolve(cwd, '.mcp.json')) return false
    return resolvedPath === homeRoot || resolvedPath.startsWith(homeRoot + '/')
  })
  if (!target) return checked
  const outcome = await register(route.harness as HarnessId, target).catch(
    (error: unknown) => ({
      action: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    })
  )
  if (
    outcome.action !== 'configured' &&
    outcome.action !== 'already-configured'
  )
    return {
      ...checked,
      warning: `${checked.warning} Registering it in ${target} failed: ${outcome.detail ?? outcome.action}.`,
    }
  const after = await checkInstallMcpTools(route, cwd, host)
  return after.status === 'registered'
    ? { ...after, registeredAt: target }
    : after
}

/**
 * Validates a local launch route before creating a server Execution so
 * missing profiles, unsupported access modes, invalid models, missing custom
 * HOME directories, missing binaries, or failing `authCheck` commands refuse
 * immediately without leaving an orphaned queued Execution in 876 Projects.
 */
export async function checkLocalInstallBeforeLaunch(options: {
  env: HostEnvironment
  target?: LaunchTarget
  /** A route the caller already resolved; checked instead of resolving `target`. */
  resolved?: { route: InstallRoute; routeName: string }
  cwd?: string
  checkBinary?: boolean
  checkAuth?: boolean
  headless?: boolean
}): Promise<PreflightResult> {
  const { env, target } = options
  if (!options.resolved && !target?.harness && !target?.account)
    return { ok: true }
  let route: InstallRoute
  let routeName: string
  if (options.resolved) {
    route = options.resolved.route
    routeName = options.resolved.routeName
  } else {
    const named = target!
    if (
      named.harness &&
      !Object.hasOwn(HARNESS_LAUNCH_PROFILES, named.harness)
    ) {
      return {
        ok: false,
        code: 'harness-unavailable',
        message: `Unsupported harness "${named.harness}".`,
        details: { harness: named.harness },
      }
    }
    try {
      const selected = mapResolvedLaunch(
        resolveLaunchTarget({
          target: {
            ...named,
            ...(!named.model?.trim() ? { omitModelFlag: true } : {}),
          },
          accounts: await readAccountsForLaunch(env, named.account),
          homeDir: env.homeDir,
        })
      )
      route = selected.route
      routeName = selected.routeName
    } catch (error) {
      if (!(error instanceof LaunchTargetError)) throw error
      return {
        ok: false,
        code: error.code === 'no-install' ? 'no-install' : 'invalid-model',
        message: error.message,
        details: error.details,
      }
    }
  }

  if (route.runtime === 't3') return { ok: true }

  if (!Object.hasOwn(HARNESS_LAUNCH_PROFILES, route.harness)) {
    return {
      ok: false,
      code: 'harness-unavailable',
      message: `Route ${routeName} uses unsupported harness "${route.harness}".`,
      details: { route: routeName, harness: route.harness },
    }
  }
  const decision = launchModel(route)
  if (decision.check !== null && !isValidModelToken(decision.check)) {
    return {
      ok: false,
      code: 'invalid-model',
      message: `Invalid model "${route.model}" for ${route.harness}: model must be a single non-empty value and must not start with "-".`,
      details: { harness: route.harness, model: route.model },
    }
  }
  if (route.env?.HOME && !existsSync(route.env.HOME)) {
    return {
      ok: false,
      code: 'workspace-missing',
      message: `Route ${routeName} sets HOME=${route.env.HOME}, which does not exist.`,
      details: { route: routeName, home: route.env.HOME },
    }
  }
  const accessMode = route.access ?? 'standard'
  if (
    !options.headless &&
    accessMode === 'trusted' &&
    !HARNESS_LAUNCH_PROFILES[route.harness]?.fullAccessFlags.length
  ) {
    const detail = `${route.harness} cannot represent trusted access`
    return {
      ok: false,
      code: 'access-unsupported',
      message: `Route ${routeName} needs ${accessMode} access, which ${route.harness} cannot provide here (${detail}). Choose another route or access mode.`,
      details: {
        route: routeName,
        access: accessMode,
        harness: route.harness,
        detail,
      },
    }
  }

  if (options.checkBinary) {
    const launchProfile = HARNESS_LAUNCH_PROFILES[route.harness]
    const searchDirs = [
      ...(route.env?.PATH?.split(env.pathSeparator) ?? []),
      ...env.pathDirs,
    ].filter(Boolean)
    if (searchDirs.length > 0) {
      const binary = await findBinary(
        { ...env, pathDirs: searchDirs },
        launchProfile.binaries
      )
      if (!binary) {
        return {
          ok: false,
          code: 'harness-unavailable',
          message: missingToolMessage(route.harness),
          details: {
            harness: route.harness,
            binaries: launchProfile.binaries,
            source: launchProfile.source,
          },
        }
      }
    }
  }

  if (options.checkAuth && route.authCheck && route.authCheck.length > 0) {
    const auth = await runConfiguredAuthCheck(
      route.authCheck,
      env,
      route.env ?? {}
    )
    const failure = configuredAuthFailure(route, routeName, auth)
    if (failure) return failure
  }

  const mcpTools = await ensureInstallMcpTools(
    route,
    options.cwd ?? process.cwd(),
    env
  )
  const mcpNote =
    mcpTools.warning ??
    (mcpTools.registeredAt
      ? `Registered the 876 MCP server for ${route.harness} in ${mcpTools.registeredAt}.`
      : null)
  return {
    ok: true,
    ...(mcpNote ? { warning: mcpNote } : {}),
    ...(mcpTools.status === 'missing' || mcpTools.status === 'broken'
      ? { mcpToolsMissing: true }
      : {}),
  }
}

/**
 * Installs the folder's packages with its own package manager (the
 * `packageManager` field, else its lockfile). With a lock directory, at most
 * one install runs per folder: a second launch waits and finds it done.
 * A failure carries the last lines of the install's output.
 */
export async function runWorkspaceInstall(
  cwd: string,
  options: {
    timeoutMs?: number
    spawn?: typeof nodeSpawn
    /** The daemon's directory for its locks. */
    lockDir?: string
    /** The launch the install is for, shown as "installing packages". */
    executionId?: string
    /** Stops the install, and the wait for one, when the launch is canceled. */
    signal?: AbortSignal
  } = {}
): Promise<{ ok: boolean; error?: string }> {
  const chosen = packageInstallCommand(cwd)
  if (!chosen.ok) return { ok: false, error: chosen.error }
  const { signal } = options
  const canceled = { ok: false, error: 'the launch was canceled' }
  const run = async () =>
    signal?.aborted ? canceled : spawnInstall(chosen.command, cwd, options)
  if (!options.lockDir) return run()
  const installed = withFolderInstallLock(
    cwd,
    options.lockDir,
    options.executionId,
    run
  )
  if (!signal) return installed
  // Another launch can hold the folder for minutes; a cancel does not wait.
  return Promise.race([
    installed,
    new Promise<typeof canceled>((resolve) => {
      if (signal.aborted) resolve(canceled)
      signal.addEventListener('abort', () => resolve(canceled), { once: true })
    }),
  ])
}

const INSTALL_OUTPUT_LINES = 20

function spawnInstall(
  command: InstallCommand,
  cwd: string,
  options: {
    timeoutMs?: number
    spawn?: typeof nodeSpawn
    signal?: AbortSignal
  }
): Promise<{ ok: boolean; error?: string }> {
  const timeoutMs = options.timeoutMs ?? 600_000
  const spawnFn = options.spawn ?? nodeSpawn
  const named = describeInstallCommand(command)
  return new Promise((resolve) => {
    let child: ReturnType<typeof nodeSpawn>
    let settled = false
    let output = ''
    let unlisten = () => {}
    const done = (ok: boolean, error?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      unlisten()
      resolve({ ok, ...(error ? { error } : {}) })
    }
    const tail = () =>
      output.trimEnd().split('\n').slice(-INSTALL_OUTPUT_LINES).join('\n')
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {}
      done(false, `${named} timed out after ${timeoutMs}ms`)
    }, timeoutMs)
    timer.unref?.()

    try {
      const ownGroup = installsInOwnGroup(options.signal)
      child = spawnFn(command.command, command.args, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: nonInteractiveGitEnv(process.env),
        ...(ownGroup ? { detached: true } : {}),
      })
      unlisten = killInstallOnAbort(child, options.signal, ownGroup, () =>
        done(false, 'the launch was canceled')
      )
      const keep = (d: unknown) => {
        output = (output + String(d)).slice(-8000)
      }
      child.stdout?.on('data', keep)
      child.stderr?.on('data', keep)
      child.on('error', (err) => {
        done(false, err.message)
      })
      child.on('exit', (code) => {
        if (code === 0) done(true)
        else
          done(
            false,
            `${named} failed with code ${code}${output.trim() ? `:\n${tail()}` : ''}`
          )
      })
    } catch (err) {
      done(false, err instanceof Error ? err.message : String(err))
    }
  })
}
