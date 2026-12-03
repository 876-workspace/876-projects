import { createHash } from 'node:crypto'
import { spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { parse as parseToml } from 'smol-toml'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESS_MODELS,
  SEED_MODELS,
  deriveHarnessAliases,
  type HarnessModelProbeParser,
} from '@876/projects/ai-catalog/seed'
import { resolveMcpLaunch, type McpLaunch } from '../canonical.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { harnessConfigPaths } from '../harnesses/adapters.js'
import { TRUSTED_ACCESS_FLAGS } from '../harnesses/command.js'
import { findBinary } from '../harnesses/shared.js'
import { isValidModelToken } from '../model-token.js'
import { registrationStatus } from '../registration.js'
import { nonInteractiveGitEnv } from './git-env.js'
import { accountInstance } from './observer.js'
import { missingAccountConfig } from './accounts.js'
import { parseHarnessEnd } from './quota-parsers.js'
import {
  checkSecretLookingEnv,
  ProfileResolutionError,
  readProfilesConfig,
  withRequestedEffort,
  type LaunchProfileEntry,
} from './profiles.js'
import {
  runEligibilityStep,
  type EligibilityCandidate,
  type EligibilityCheck,
} from './eligibility.js'
import { redactSecrets } from './redact.js'
import {
  ROOT_REFUSAL_PATTERN,
  headlessProfileEnv,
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
  profile: LaunchProfileEntry,
  host: HostEnvironment,
  isRoot: boolean
) => Promise<string | null>

/**
 * Starts the harness with the trusted flag the daemon passes headless and the
 * env it would get, and reports why it refused. Claude Code checks the flag
 * (and root) before it reads any prompt, so `--version` spends no tokens.
 */
export const probeHeadlessLaunch: ProbeHeadlessLaunchFn = async (
  profile,
  host,
  isRoot
) => {
  const harness = profile.harness as HarnessId
  const flag = TRUSTED_ACCESS_FLAGS[harness]
  const binary = HARNESS_LAUNCH_PROFILES[harness]?.binaries[0]
  if (!flag || !binary) return null
  const profileEnv = headlessProfileEnv(profile, isRoot)
  const path = [
    ...(profileEnv.PATH?.split(host.pathSeparator) ?? []),
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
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
      done(null)
    }, 15_000)
    timer.unref?.()
    let child: ReturnType<typeof nodeSpawn> | undefined
    try {
      child = nodeSpawn(binary, [flag, '--version'], {
        env: { ...process.env, ...profileEnv, PATH: path },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      return done(error instanceof Error ? error.message : String(error))
    }
    const record = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-2000)
    }
    child.stdout?.on('data', record)
    child.stderr?.on('data', record)
    child.on('error', (error) => done(error.message))
    child.on('close', (code) =>
      done(
        code === 0 && !ROOT_REFUSAL_PATTERN.test(output)
          ? null
          : redactSecrets(output.trim()) || `exited with code ${code}`
      )
    )
  })
}

export type ProbeVersionFn = (
  harnessId: HarnessId,
  host: HostEnvironment,
  profileEnv?: Record<string, string>
) => Promise<string | null>

export const HARNESS_VERSION_COMMANDS = Object.fromEntries(
  Object.entries(HARNESS_LAUNCH_PROFILES).map(([id, profile]) => [
    id,
    [profile.binaries[0]!, ...profile.probes.version],
  ])
) as Record<HarnessId, string[]>

const VERSION_PATTERN = /(\d+\.\d+\.\d+[^\s]*)/

export async function probeHarnessVersion(
  harnessId: HarnessId,
  host: HostEnvironment,
  profileEnv?: Record<string, string>
): Promise<string | null> {
  const command = HARNESS_VERSION_COMMANDS[harnessId]
  if (!command) return null
  const path = [
    ...(profileEnv?.PATH?.split(host.pathSeparator) ?? []),
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  let child: ReturnType<typeof nodeSpawn>
  try {
    child = nodeSpawn(command[0], command.slice(1), {
      env: { ...process.env, ...(profileEnv ?? {}), PATH: path },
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
  | 'invalid-model'
  | 'route-suspended'
  | 'workspace-missing'
  | 'workspace-not-installed'
  | 'mcp-unavailable'
  | 'access-unsupported'
  | 'profile-not-found'
  | 'account-config-required'
  | 'no-healthy-route'
  | 'policy-refused'

export const PREFLIGHT_ERROR_CODES: Record<PreflightCode, string> = {
  'harness-unavailable': 'projects/harness-unavailable',
  'auth-required': 'projects/auth-required',
  'invalid-model': 'projects/invalid-model',
  'route-suspended': 'projects/route-suspended',
  'workspace-missing': 'projects/workspace-missing',
  'workspace-not-installed': 'projects/workspace-not-installed',
  'mcp-unavailable': 'projects/mcp-unavailable',
  'access-unsupported': 'projects/access-unsupported',
  'profile-not-found': 'projects/profile-not-found',
  'account-config-required': 'projects/account-config-required',
  'no-healthy-route': 'projects/no-healthy-route',
  'policy-refused': 'projects/execution-policy-refused',
}

export interface PreflightResult {
  ok: boolean
  code?: PreflightCode
  message?: string
  details?: Record<string, unknown>
  warning?: string
  /** True when the profile's effective HOME/config lacks working 876 MCP tools. */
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
  claude: {
    sonnet: 'claude-sonnet-5-5',
    opus: 'claude-opus-5-5',
    haiku: 'claude-haiku-5-5',
    fable: 'claude-fable-5-2',
  },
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

const GLOBAL_MODEL_ALIASES: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>()
  for (const model of SEED_MODELS) {
    for (const entry of model.aliases ?? []) {
      map.set(entry.alias.toLowerCase(), model.key)
    }
  }
  return map
})()

export { isValidModelToken }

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
  // agy model IDs carry an effort suffix (e.g. claude-sonnet-5-5-high), so
  // un-suffixed global catalog aliases never map to an ID agy accepts.
  if (harnessId !== 'agy') {
    const globalTarget = GLOBAL_MODEL_ALIASES.get(lower)
    if (globalTarget) return globalTarget
  }
  return trimmed
}

export function getCatalogModelsForHarness(harnessId: HarnessId): string[] {
  const models = new Set<string>()
  for (const [catalogKey, launchId] of Object.entries(CATALOG_LAUNCH_IDS)) {
    if (launchId === harnessId) {
      for (const entry of SEED_HARNESS_MODELS) {
        if (entry.harnessKey === catalogKey) {
          models.add(entry.rawModelIdentifier)
          models.add(entry.modelKey)
        }
      }
    }
  }
  for (const entry of SEED_HARNESS_MODELS) {
    if (entry.harnessKey === harnessId) {
      models.add(entry.rawModelIdentifier)
      models.add(entry.modelKey)
    }
  }
  if (harnessId === 'claude') {
    for (const model of SEED_MODELS) {
      if (
        model.providerKey === 'anthropic' &&
        model.recordClass !== 'restricted' &&
        (model.lifecycle === 'active' ||
          model.verificationStatus === 'verified')
      ) {
        models.add(model.key)
      }
    }
  }
  return Array.from(models)
}

export function getHarnessModelListingProbe(
  harnessId: HarnessId
): { command: string[]; parser: HarnessModelProbeParser } | null {
  const profile = HARNESS_LAUNCH_PROFILES[harnessId]
  const modelsProbe = profile?.probes?.models
  if (!modelsProbe) return null
  return {
    command: [profile.binaries[0]!, ...modelsProbe.args],
    parser: modelsProbe.parser,
  }
}

export function getHarnessModelListingCommand(
  harnessId: HarnessId
): string[] | null {
  return getHarnessModelListingProbe(harnessId)?.command ?? null
}

const MODEL_CACHE_TTL_MS = 24 * 60 * 60 * 1000

export function parseModelsOutput(
  output: string,
  parser: HarnessModelProbeParser = 'lines'
): string[] {
  const clean = output.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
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
    if (
      match?.[1] &&
      !match[1].startsWith('-') &&
      !match[1].startsWith('/')
    ) {
      models.push(match[1])
    }
  }
  return Array.from(new Set(models))
}

function candidateConfigFilesForDefaultModel(
  harnessId: HarnessId,
  homeDir: string,
  profileEnv: Record<string, string>
): string[] {
  const effectiveHome = profileEnv.HOME || homeDir
  if (harnessId === 'claude') {
    const claudeDir =
      profileEnv.CLAUDE_CONFIG_DIR || join(effectiveHome, '.claude')
    return [join(claudeDir, 'settings.json')]
  }
  if (harnessId === 'codex') {
    const codexDir = profileEnv.CODEX_HOME || join(effectiveHome, '.codex')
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
  profileEnv: Record<string, string> = {}
): Promise<string | null> {
  const candidates = candidateConfigFilesForDefaultModel(
    harnessId,
    homeDir,
    profileEnv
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
          ? raw
              .replace(/\/\*[\s\S]*?\*\//g, '')
              .replace(/^\s*\/\/.*$/gm, '')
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
  profileEnv: Record<string, string>
): string[] {
  const effectiveHome = profileEnv.HOME || homeDir
  if (harnessId === 'claude') {
    const claudeDir =
      profileEnv.CLAUDE_CONFIG_DIR || join(effectiveHome, '.claude')
    return [join(claudeDir, '.credentials.json')]
  }
  if (harnessId === 'codex') {
    const codexDir = profileEnv.CODEX_HOME || join(effectiveHome, '.codex')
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
  profileEnv: Record<string, string> = {}
): Promise<string | null> {
  const files = Array.from(
    new Set(candidateLoginFiles(harnessId, homeDir, profileEnv))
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
  profileEnv: Record<string, string> = {}
): string {
  const scopedDir =
    (harnessId === 'claude' ? profileEnv.CLAUDE_CONFIG_DIR : undefined) ||
    (harnessId === 'codex' ? profileEnv.CODEX_HOME : undefined) ||
    profileEnv.HOME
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
  profileEnv: Record<string, string> = {}
): string {
  const accountKey = resolveModelCacheAccountKey(
    harnessId,
    account,
    homeDir,
    profileEnv
  )
  return join(homeDir, '.876', 'cache', `models-${harnessId}-${accountKey}.json`)
}

interface ModelCacheRecord {
  cachedAt?: number
  harness?: string
  account?: string
  harnessVersion?: string | null
  loginFingerprint?: string | null
  models?: string[]
  /** Models the account itself listed, without catalog entries. */
  accountModels?: string[]
  launchedModels?: string[]
}

export interface ResolveHarnessModelsOptions {
  forceRefresh?: boolean
  expectedModel?: string
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
  /** Set when the caller needs the models the account itself lists, without catalog entries. */
  requireAccountListing?: boolean
  /** Receives the models the account lists, or null when no listing was available. */
  report?: { accountModels?: string[] | null }
}

async function probeHarnessModels(
  listingProbe: { command: string[]; parser: HarnessModelProbeParser },
  host: HostEnvironment,
  profileEnv: Record<string, string>
): Promise<string[] | null> {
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
          env: { ...process.env, PATH: path, ...profileEnv },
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
    return parseModelsOutput(output, listingProbe.parser)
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
  /** The profile's env (for example HOME for a second agy account); the listing must see the same account. */
  profileEnv: Record<string, string> = {},
  options: ResolveHarnessModelsOptions = {}
): Promise<string[] | null> {
  const accountKey = resolveModelCacheAccountKey(
    harnessId,
    account,
    host.homeDir,
    profileEnv
  )
  const cacheFile = getModelCacheFilePath(
    harnessId,
    account,
    host.homeDir,
    profileEnv
  )
  const loginFingerprint = await computeHarnessLoginFingerprint(
    harnessId,
    host.homeDir,
    profileEnv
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

    const hasAccountListing =
      !options.requireAccountListing || Array.isArray(cachedData.accountModels)
    if (
      hasFreshTtl &&
      hasModels &&
      hasAccountListing &&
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
      if (options.report) {
        options.report.accountModels = Array.isArray(cachedData.accountModels)
          ? cachedData.accountModels
          : null
      }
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
    discovered = await probeHarnessModels(listingProbe, host, profileEnv)
  }

  const models = new Set<string>()
  if (options.report) {
    options.report.accountModels =
      discovered && discovered.length > 0 ? [...discovered] : null
  }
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
      profileEnv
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
            ...(discovered && discovered.length > 0
              ? { accountModels: [...discovered] }
              : {}),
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

/**
 * Records a model in the harness model cache after evidence of a successful
 * model turn or clean exit.
 */
export async function recordLaunchedHarnessModel(options: {
  harness: HarnessId
  model: string
  account?: string
  host: HostEnvironment
  profileEnv?: Record<string, string>
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
}): Promise<void> {
  const trimmed = options.model.trim()
  if (!isValidModelToken(trimmed) || trimmed === 'default') return
  const profileEnv = options.profileEnv ?? {}
  const accountKey = resolveModelCacheAccountKey(
    options.harness,
    options.account,
    options.host.homeDir,
    profileEnv
  )
  const cacheFile = getModelCacheFilePath(
    options.harness,
    options.account,
    options.host.homeDir,
    profileEnv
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
    profileEnv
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

export interface RunPreflightOptions {
  profile: LaunchProfileEntry
  profileName?: string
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
   * would give it, failing when that launch would be refused. `profiles check`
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
  account?: string
  host: HostEnvironment
  profileEnv?: Record<string, string>
  harnessVersion?: string | null
  probeVersion?: ProbeVersionFn
  /** Refuse a model the account's own listing does not contain, instead of warning. */
  refuseUnavailable?: boolean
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
  const report: { accountModels?: string[] | null } = {}
  const availableModels = await resolveHarnessModels(
    options.harness,
    options.account,
    options.host,
    options.listModels,
    options.profileEnv ?? {},
    {
      expectedModel: resolvedModel,
      ...(options.refuseUnavailable
        ? { requireAccountListing: true, report }
        : {}),
      ...(options.harnessVersion !== undefined
        ? { harnessVersion: options.harnessVersion }
        : {}),
      ...(options.probeVersion ? { probeVersion: options.probeVersion } : {}),
    }
  )
  const resolvedLower = resolvedModel.toLowerCase()
  const trimmedLower = trimmed.toLowerCase()
  const matches = Boolean(
    availableModels?.some((m) => {
      const lower = m.toLowerCase()
      return lower === resolvedLower || lower === trimmedLower
    })
  )
  if (options.refuseUnavailable) {
    const accountModels = report.accountModels
    const accountHas = accountModels?.some((m) => {
      const lower = m.toLowerCase()
      return lower === resolvedLower || lower === trimmedLower
    })
    if (accountModels && accountModels.length > 0 && !accountHas) {
      return {
        ok: false,
        code: 'invalid-model',
        message: `Model "${trimmed}" is not available to the ${options.account ?? options.harness} account for ${options.harness}. The account offers: ${accountModels.join(', ')}. Pick a profile whose model the account offers, or fix the profile.`,
        details: {
          harness: options.harness,
          model: trimmed,
          ...(options.account ? { account: options.account } : {}),
          available: accountModels,
        },
      }
    }
  }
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

async function checkAccountConfig(
  host: HostEnvironment,
  profile: LaunchProfileEntry,
  name: string
): Promise<PreflightResult | null> {
  const variable = await missingAccountConfig(host, profile)
  return variable ? {
    ok: false,
    code: 'account-config-required',
    message: `Profile ${name} must set ${variable} because multiple ${profile.harness} accounts are configured.`,
    details: { profile: name, harness: profile.harness, variable },
  } : null
}

export async function runPreflight(
  options: RunPreflightOptions
): Promise<PreflightResult> {
  let profile = options.profile
  let profileName = options.profileName ?? profile.harness
  const cwd = options.cwd ?? process.cwd()
  const host = options.env ?? hostEnvironmentFromProcess()
  const probes = options.probes ?? {}
  const warnings: string[] = []
  const accountFailure = await checkAccountConfig(host, profile, profileName)
  if (accountFailure) return accountFailure

  if (profile.runtime !== 't3' && !isValidModelToken(profile.model)) {
    return {
      ok: false,
      code: 'invalid-model',
      message: `Invalid model "${profile.model}" for ${profile.harness}: model must be a single non-empty value and must not start with "-".`,
      details: {
        harness: profile.harness,
        model: profile.model,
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
  if (profile.runtime !== 't3' && !options.usageOnly) {
    const failure = workspaceFailure()
    if (failure) return failure
  }

  // 2. Eligibility: may this route work on this Brief at all?
  let usageCandidates = options.usage?.candidates
  if (usageCandidates) {
    const checks = await Promise.all(usageCandidates.map(async (candidate) =>
      (await missingAccountConfig(host, candidate.profile)) ? null : candidate
    ))
    usageCandidates = checks.filter((candidate) => candidate !== null)
  }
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
    if (!allowed.has(profileName)) {
      const next = usageCandidates?.[0] ?? eligibility.eligible[0]!
      profile = next.profile
      profileName = next.name
      const failure = await checkAccountConfig(host, profile, profileName)
      if (failure) return failure
    }
  }

  // 3. Usage only ranks permitted candidates.
  let chose: string | undefined
  if (options.usage && usageCandidates?.length) {
    const eligible = new Map(options.eligibility?.candidates.map((candidate) => [candidate.name, candidate.accountRef]))
    const usage = await runUsageStep(
      { candidates: usageCandidates.map((candidate) => ({
        ...candidate, accountRef: candidate.accountRef ?? eligible.get(candidate.name) ?? undefined,
      })) },
      options.usage.deps
    )
    profile = usage.chosen.profile
    profileName = usage.chosen.name
    if (usage.chose) chose = usage.chose
    if (usage.warning) warnings.push(usage.warning)
  }
  const withUsage = (result: PreflightResult): PreflightResult => ({
    ...result,
    ...(profileName !== (options.profileName ?? options.profile.harness)
      ? { chosen: { name: profileName, profile } }
      : {}),
    ...(chose ? { chose } : {}),
    ...(warnings.length
      ? { warning: [result.warning, ...warnings].filter(Boolean).join(' ') }
      : {}),
  })
  if (options.usageOnly) {
    if (profile.runtime !== 't3') {
      const modelCheck = await validateHarnessModel({
        harness: profile.harness as HarnessId,
        model: profile.model,
        account: profile.account,
        host,
        profileEnv: profile.env ?? {},
        refuseUnavailable: profile.harness === 'agy',
        listModels: probes.listModels,
        probeVersion: probes.probeVersion,
      })
      if (!modelCheck.ok) return modelCheck
      if (modelCheck.warning) warnings.push(modelCheck.warning)
    }
    return withUsage({ ok: true })
  }
  // T3 profiles launch no local harness; T3 credentials are checked at launch.
  if (profile.runtime === 't3') return withUsage({ ok: true })
  if (options.profile.runtime === 't3') {
    // The step moved a T3 request onto a local profile: its workspace matters now.
    const failure = workspaceFailure()
    if (failure) return failure
  }

  // 4. Access mode and profile environment checks
  if (profile.env?.HOME && !existsSync(profile.env.HOME)) {
    return {
      ok: false,
      code: 'workspace-missing',
      message: `Profile ${profileName} sets HOME=${profile.env.HOME}, which does not exist.`,
      details: { profile: profileName, home: profile.env.HOME },
    }
  }
  const accessMode = profile.access ?? 'standard'
  if (accessMode === 'trusted') {
    if (profile.harness !== 'codex' && profile.harness !== 'claude') {
      const detail = `${profile.harness} cannot represent trusted access`
      return {
        ok: false,
        code: 'access-unsupported',
        message: `Profile ${profileName} needs ${accessMode} access, which ${profile.harness} cannot provide here (${detail}). Choose another profile or access mode.`,
        details: {
          profile: profileName,
          access: accessMode,
          harness: profile.harness,
          detail,
        },
      }
    }
  }

  const rootFailure = rootSandboxFailure(
    profile,
    profileName,
    options.isRoot
  )
  if (rootFailure) {
    return {
      ok: false,
      code: 'access-unsupported',
      message: rootFailure,
      details: {
        profile: profileName,
        harness: profile.harness,
        setting: 'rootSandbox',
      },
    }
  }

  // 5. Harness availability check
  const probeVersion = probes.probeVersion ?? probeHarnessVersion
  const harnessVersion = await probeVersion(
    profile.harness as HarnessId,
    host,
    profile.env
  )
  if (harnessVersion === null) {
    const detail = 'binary not found or exited with failure'
    return {
      ok: false,
      code: 'harness-unavailable',
      message: `${profile.harness} is not installed or did not start (${detail}). Install it or choose another profile.`,
      details: { harness: profile.harness, detail },
    }
  }

  if (options.probeHeadlessLaunch && TRUSTED_ACCESS_FLAGS[profile.harness]) {
    const refusal = await (probes.probeLaunch ?? probeHeadlessLaunch)(
      profile,
      host,
      options.isRoot ?? runningAsRoot()
    )
    if (refusal) {
      return {
        ok: false,
        code: 'access-unsupported',
        message: `Headless launch of ${profileName} would fail: ${refusal}`,
        details: { profile: profileName, harness: profile.harness },
      }
    }
  }

  // 6. Auth check
  const reportedAuthRefusal = (detail: string | undefined): PreflightResult | undefined => {
    if (!detail) return
    const parsed = parseHarnessEnd({
      exitCode: 1, signal: null, tail: detail,
      launch: { harness: profile.harness, model: profile.model },
    })
    if (parsed.class !== 'auth') return
    return {
      ok: false, code: 'auth-required', message: parsed.evidence,
      details: { profile: profileName, harness: profile.harness },
    }
  }
  if (profile.authCheck && profile.authCheck.length > 0) {
    if (probes.runAuthCheck) {
      const authResult = await probes.runAuthCheck(
        profile.authCheck,
        profile.env ?? {}
      )
      if (!authResult.ok) {
        const failure = reportedAuthRefusal(authResult.detail)
        if (failure) return failure
      }
    } else {
      const authCmd = profile.authCheck
      const authExit = await new Promise<{ ok: boolean; detail?: string }>(
        (resolve) => {
          let output = ''
          let settled = false
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true
              try {
                child.kill('SIGKILL')
              } catch {}
              resolve({ ok: false, detail: 'authCheck timed out' })
            }
          }, 10_000)
          timer.unref?.()

          const path = [
            ...host.pathDirs,
            ...(process.env.PATH?.split(host.pathSeparator) ?? []),
          ]
            .filter(Boolean)
            .join(host.pathSeparator)

          const child = nodeSpawn(authCmd[0], authCmd.slice(1), {
            env: { ...process.env, PATH: path, ...(profile.env ?? {}) },
            stdio: ['ignore', 'pipe', 'pipe'],
          })
          const record = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000) }
          child.stdout?.on('data', record)
          child.stderr?.on('data', record)
          child.on('error', (err) => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve({ ok: false, detail: err.message })
            }
          })
          child.on('close', (code) => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve(
                code === 0
                  ? { ok: true }
                  : {
                      ok: false,
                      detail:
                        output.trim() || `command exited with code ${code}`,
                    }
              )
            }
          })
        }
      )
      if (!authExit.ok) {
        const failure = reportedAuthRefusal(authExit.detail)
        if (failure) return failure
      }
    }
  }

  // 7. Model validation check
  const modelCheck = await validateHarnessModel({
    harness: profile.harness as HarnessId,
    model: profile.model,
    account: profile.account,
    host,
    profileEnv: profile.env ?? {},
    harnessVersion,
    refuseUnavailable: profile.harness === 'agy',
    listModels: probes.listModels,
  })
  if (!modelCheck.ok) {
    return modelCheck
  }
  if (modelCheck.warning) {
    warnings.push(modelCheck.warning)
  }

  // 8. MCP server availability check
  if (
    !options.skipMcp &&
    HARNESS_LAUNCH_PROFILES[profile.harness as HarnessId]?.mcp
  ) {
    const probeMcp = probes.probeMcp ?? probeProjectsMcp
    const mcpError = await probeMcp(host)
    if (mcpError) {
      return {
        ok: false,
        code: 'mcp-unavailable',
        message: `The 876 MCP server does not start for ${profile.harness} in ${cwd} (${mcpError}). Run eight76 doctor and fix what it reports.`,
        details: {
          harness: profile.harness,
          cwd,
          detail: mcpError,
        },
      }
    }
  }

  const mcpTools = await checkProfileMcpTools(profile, cwd, host)
  if (mcpTools.warning) warnings.push(mcpTools.warning)

  return withUsage({
    ok: true,
    harnessVersion,
    ...(mcpTools.status === 'missing' || mcpTools.status === 'broken'
      ? { mcpToolsMissing: true }
      : {}),
  })
}

export type ProfileMcpToolsStatus =
  | 'registered'
  | 'missing'
  | 'broken'
  | 'unknown'
  | 'unsupported'

export type ProfileMcpToolsResult = {
  status: ProfileMcpToolsStatus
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
 * Inspects the harness MCP configuration that a launch profile will actually
 * see at runtime (honoring custom `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`,
 * and project `.mcp.json` for Claude). Reports when 876 MCP tools are missing
 * or broken so the launcher can warn and inline the Brief text in the prompt.
 */
export async function checkProfileMcpTools(
  profile: { harness: HarnessId | string; env?: Record<string, string> },
  cwd: string,
  host: HostEnvironment
): Promise<ProfileMcpToolsResult> {
  const harness = profile.harness as HarnessId
  const effectiveHome = profile.env?.HOME || host.homeDir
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
    profile.env?.HOME && resolve(profile.env.HOME) !== resolve(host.homeDir)
  )
  let files: string[]
  let configDir: string
  if (harness === 'claude') {
    const dir =
      profile.env?.CLAUDE_CONFIG_DIR ??
      (profile.env?.HOME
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
      profile.env?.CODEX_HOME ??
      (profile.env?.HOME
        ? join(effectiveHome, '.codex')
        : (process.env.CODEX_HOME ?? join(effectiveHome, '.codex')))
    configDir = dir
    files = [join(dir, 'config.toml')]
  } else {
    files = harnessConfigPaths({ ...host, homeDir: effectiveHome }, harness)
    configDir = files[0] ? dirname(files[0]) : effectiveHome
  }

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
    if (harness === 'claude' && state === 'missing' && claudeTextHas876Mcp(text)) {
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

  const canJudge = hasCustomHome || sawAnyFile || existsSync(configDir)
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
    warning: `Warning: no 876 MCP server is registered for ${harness} in ${files.join(' or ')}, so a ${harness} worker with this profile will run without 876 tools. Run eight76 setup with HOME=${effectiveHome}.`,
    configPaths: files,
    effectiveHome,
  }
}

/**
 * Validates a local launch profile before creating a server Execution so
 * missing profiles, unsupported access modes, invalid models, missing custom
 * HOME directories, missing binaries, or failing `authCheck` commands refuse
 * immediately without leaving an orphaned queued Execution in 876 Projects.
 */
export async function checkLocalProfileBeforeLaunch(options: {
  env: HostEnvironment
  target?: {
    profile?: string
    harness?: string
    model?: string
    effort?: string
  }
  cwd?: string
  profiles?: Record<string, LaunchProfileEntry>
  checkBinary?: boolean
  checkAuth?: boolean
}): Promise<PreflightResult> {
  const { env, target } = options
  if (!target?.profile && !target?.harness) return { ok: true }
  const profiles = options.profiles ?? (await readProfilesConfig(env)).profiles
  let profile: LaunchProfileEntry
  let profileName: string
  if (target.profile) {
    const found = profiles[target.profile]
    if (!found) {
      const available = Object.keys(profiles).join(', ') || 'none'
      return {
        ok: false,
        code: 'profile-not-found',
        message: `No launch profile named "${target.profile}" on this machine. Available: ${available}. Add one with eight76 profiles add.`,
        details: { profile: target.profile, profiles: Object.keys(profiles) },
      }
    }
    try {
      profile = withRequestedEffort(target.profile, found, target.effort)
    } catch (error) {
      if (!(error instanceof ProfileResolutionError)) throw error
      return {
        ok: false,
        code: 'invalid-model',
        message: error.message,
        details: error.details,
      }
    }
    profileName = target.profile
  } else {
    const harness = target.harness!
    if (!Object.hasOwn(HARNESS_LAUNCH_PROFILES, harness)) {
      return {
        ok: false,
        code: 'harness-unavailable',
        message: `Unsupported harness "${harness}".`,
        details: { harness },
      }
    }
    const model = target.model ?? 'default'
    profile = {
      harness: harness as HarnessId,
      model,
      ...(target.effort ? { effort: target.effort } : {}),
      access: 'standard',
    }
    profileName = harness
  }

  const accountFailure = await checkAccountConfig(env, profile, profileName)
  if (accountFailure) return accountFailure
  if (profile.runtime === 't3') return { ok: true }

  if (!Object.hasOwn(HARNESS_LAUNCH_PROFILES, profile.harness)) {
    return {
      ok: false,
      code: 'harness-unavailable',
      message: `Profile ${profileName} uses unsupported harness "${profile.harness}".`,
      details: { profile: profileName, harness: profile.harness },
    }
  }
  if (!isValidModelToken(profile.model)) {
    return {
      ok: false,
      code: 'invalid-model',
      message: `Invalid model "${profile.model}" for ${profile.harness}: model must be a single non-empty value and must not start with "-".`,
      details: { harness: profile.harness, model: profile.model },
    }
  }
  if (profile.env?.HOME && !existsSync(profile.env.HOME)) {
    return {
      ok: false,
      code: 'workspace-missing',
      message: `Profile ${profileName} sets HOME=${profile.env.HOME}, which does not exist.`,
      details: { profile: profileName, home: profile.env.HOME },
    }
  }
  const accessMode = profile.access ?? 'standard'
  if (
    accessMode === 'trusted' &&
    profile.harness !== 'codex' &&
    profile.harness !== 'claude'
  ) {
    const detail = `${profile.harness} cannot represent trusted access`
    return {
      ok: false,
      code: 'access-unsupported',
      message: `Profile ${profileName} needs ${accessMode} access, which ${profile.harness} cannot provide here (${detail}). Choose another profile or access mode.`,
      details: {
        profile: profileName,
        access: accessMode,
        harness: profile.harness,
        detail,
      },
    }
  }

  if (options.checkBinary) {
    const launchProfile = HARNESS_LAUNCH_PROFILES[profile.harness]
    const searchDirs = [
      ...(profile.env?.PATH?.split(env.pathSeparator) ?? []),
      ...env.pathDirs,
    ].filter(Boolean)
    if (searchDirs.length > 0) {
      const binary = await findBinary(
        { ...env, pathDirs: searchDirs },
        launchProfile.binaries
      )
      if (!binary) {
        const detail = `binary not found (${launchProfile.binaries.join(', ')})`
        return {
          ok: false,
          code: 'harness-unavailable',
          message: `${profile.harness} is not installed or did not start (${detail}). Install it or choose another profile.`,
          details: { harness: profile.harness, detail },
        }
      }
    }
  }

  if (options.checkAuth && profile.authCheck && profile.authCheck.length > 0) {
    const authCmd = profile.authCheck
    const authExit = await new Promise<{ ok: boolean; detail?: string }>(
      (resolvePromise) => {
        let stderr = ''
        let settled = false
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true
            try {
              child.kill('SIGKILL')
            } catch {}
            resolvePromise({ ok: false, detail: 'authCheck timed out' })
          }
        }, 10_000)
        timer.unref?.()
        const path = [
          ...(profile.env?.PATH?.split(env.pathSeparator) ?? []),
          ...env.pathDirs,
          ...(process.env.PATH?.split(env.pathSeparator) ?? []),
        ]
          .filter(Boolean)
          .join(env.pathSeparator)
        const child = nodeSpawn(authCmd[0]!, authCmd.slice(1), {
          env: { ...process.env, ...(profile.env ?? {}), PATH: path },
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        child.stderr?.on('data', (d) => {
          stderr = (stderr + String(d)).slice(-500)
        })
        child.on('error', (err) => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolvePromise({ ok: false, detail: err.message })
          }
        })
        child.on('exit', (code) => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolvePromise(
              code === 0
                ? { ok: true }
                : {
                    ok: false,
                    detail: stderr.trim() || `command exited with code ${code}`,
                  }
            )
          }
        })
      }
    )
    if (!authExit.ok) {
      const accountLabel =
        profile.account ??
        accountInstance(profile.harness, profile.env ?? {}, env.homeDir) ??
        profileName
      return {
        ok: false,
        code: 'auth-required',
        message: `auth: ${accountLabel} on ${hostname()} is signed out`,
        details: {
          profile: profileName,
          harness: profile.harness,
          detail: authExit.detail ?? 'authCheck exited non-zero',
        },
      }
    }
  }

  const mcpTools = await checkProfileMcpTools(
    profile,
    options.cwd ?? process.cwd(),
    env
  )
  return {
    ok: true,
    ...(mcpTools.warning ? { warning: mcpTools.warning } : {}),
    ...(mcpTools.status === 'missing' || mcpTools.status === 'broken'
      ? { mcpToolsMissing: true }
      : {}),
  }
}

/**
 * Run pnpm install --frozen-lockfile in cwd when only workspace-not-installed failed.
 * Time-boxed to 10 minutes (600,000 ms).
 */
export async function runWorkspaceInstall(
  cwd: string,
  options: {
    timeoutMs?: number
    spawn?: typeof nodeSpawn
  } = {}
): Promise<{ ok: boolean; error?: string }> {
  const timeoutMs = options.timeoutMs ?? 600_000
  const spawnFn = options.spawn ?? nodeSpawn

  return new Promise((resolve) => {
    let child: ReturnType<typeof nodeSpawn>
    let settled = false
    let stderr = ''
    const done = (ok: boolean, error?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok, ...(error ? { error } : {}) })
    }
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {}
      done(false, `pnpm install timed out after ${timeoutMs}ms`)
    }, timeoutMs)
    timer.unref?.()

    try {
      child = spawnFn('pnpm', ['install', '--frozen-lockfile'], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: nonInteractiveGitEnv(process.env),
      })
      child.stderr?.on('data', (d) => {
        stderr = (stderr + String(d)).slice(-2000)
      })
      child.on('error', (err) => {
        done(false, err.message)
      })
      child.on('exit', (code) => {
        if (code === 0) {
          done(true)
        } else {
          done(
            false,
            `pnpm install failed with code ${code}${stderr ? `: ${stderr.trim()}` : ''}`
          )
        }
      })
    } catch (err) {
      done(false, err instanceof Error ? err.message : String(err))
    }
  })
}
