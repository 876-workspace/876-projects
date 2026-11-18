import { createHash } from 'node:crypto'
import { spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { dirname, join } from 'node:path'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESS_MODELS,
  SEED_MODELS,
  deriveHarnessAliases,
} from '@876/projects/ai-catalog/seed'
import { resolveMcpLaunch, type McpLaunch } from '../canonical.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { accountInstance } from './observer.js'
import type { LaunchProfileEntry } from './profiles.js'
import {
  runEligibilityStep,
  type EligibilityCandidate,
  type EligibilityCheck,
} from './eligibility.js'
import { redactSecrets } from './redact.js'
import {
  runUsageStep,
  type UsageCandidate,
  type UsageStepDeps,
} from './usage-preflight.js'

/**
 * Upper bound for the preflight check that the Projects MCP server starts.
 */
export const MCP_START_PROBE_TIMEOUT_MS = 90_000

export type ProbeMcpFn = (host: HostEnvironment) => Promise<string | null>

export type ProbeVersionFn = (
  harnessId: HarnessId,
  host: HostEnvironment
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
  host: HostEnvironment
): Promise<string | null> {
  const command = HARNESS_VERSION_COMMANDS[harnessId]
  if (!command) return null
  const path = [
    ...host.pathDirs,
    ...(process.env.PATH?.split(host.pathSeparator) ?? []),
  ]
    .filter(Boolean)
    .join(host.pathSeparator)
  let child: ReturnType<typeof nodeSpawn>
  try {
    child = nodeSpawn(command[0], command.slice(1), {
      env: { ...process.env, PATH: path },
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
  | 'no-quota'
  | 'workspace-missing'
  | 'workspace-not-installed'
  | 'mcp-unavailable'
  | 'access-unsupported'
  | 'profile-not-found'
  | 'no-healthy-route'
  | 'policy-refused'

export const PREFLIGHT_ERROR_CODES: Record<PreflightCode, string> = {
  'harness-unavailable': 'projects/harness-unavailable',
  'auth-required': 'projects/auth-required',
  'invalid-model': 'projects/invalid-model',
  'route-suspended': 'projects/route-suspended',
  'no-quota': 'projects/no-quota',
  'workspace-missing': 'projects/workspace-missing',
  'workspace-not-installed': 'projects/workspace-not-installed',
  'mcp-unavailable': 'projects/mcp-unavailable',
  'access-unsupported': 'projects/access-unsupported',
  'profile-not-found': 'projects/profile-not-found',
  'no-healthy-route': 'projects/no-healthy-route',
  'policy-refused': 'projects/execution-policy-refused',
}

export interface PreflightResult {
  ok: boolean
  code?: PreflightCode
  message?: string
  details?: Record<string, unknown>
  warning?: string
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
    fable: 'claude-fable-5-1',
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

/**
 * Resolves a harness's documented CLI model alias or catalog alias to a
 * concrete model identifier before validation.
 */
export function resolveHarnessModelAlias(
  harnessId: HarnessId,
  model: string,
  availableModels?: readonly string[] | null
): string {
  const trimmed = model.trim()
  const lower = trimmed.toLowerCase()
  if (availableModels) {
    const exact = availableModels.find((m) => m.toLowerCase() === lower)
    if (exact) return exact
  }
  const docTarget = HARNESS_MODEL_ALIASES[harnessId]?.[lower]
  if (docTarget) {
    if (!availableModels) return docTarget
    const exactTarget = availableModels.find(
      (m) => m.toLowerCase() === docTarget.toLowerCase()
    )
    if (exactTarget) return exactTarget
    const familyPattern = new RegExp(`(?:^|[-/])${lower}(?:$|[-.])`, 'i')
    const familyMatch = availableModels.find((m) => familyPattern.test(m))
    if (familyMatch) return familyMatch
    return docTarget
  }
  const scopedTarget = CATALOG_ALIASES_BY_HARNESS.get(harnessId)?.get(lower)
  if (scopedTarget) return scopedTarget
  const globalTarget = GLOBAL_MODEL_ALIASES.get(lower)
  if (globalTarget) return globalTarget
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

export function getHarnessModelListingCommand(
  harnessId: HarnessId
): string[] | null {
  const profile = HARNESS_LAUNCH_PROFILES[harnessId]
  if (!profile?.probes?.readOnly) return null
  for (const probe of profile.probes.readOnly) {
    if (probe.includes('models') || probe.includes('--list-models')) {
      return [profile.binaries[0]!, ...probe]
    }
  }
  return null
}

const MODEL_CACHE_TTL_MS = 24 * 60 * 60 * 1000

function parseModelsOutput(output: string): string[] {
  const models: string[] = []
  const clean = output.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
  for (const rawLine of clean.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (
      line.startsWith('Fetching') ||
      line.startsWith('Available') ||
      line.startsWith('Loading') ||
      line.startsWith('Models:')
    )
      continue
    const match = /^([a-zA-Z0-9_.-]+)/.exec(line)
    if (match?.[1]) {
      models.push(match[1])
    }
  }
  return models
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
  profileEnv: Record<string, string> = {}
): Promise<string[] | null> {
  if (customRunner) {
    return customRunner(harnessId, account)
  }

  const cacheFile = join(
    host.homeDir,
    '.876',
    'cache',
    `models-${harnessId}-${account || (profileEnv.HOME ? createHash('sha256').update(profileEnv.HOME).digest('hex').slice(0, 12) : 'default')}.json`
  )

  try {
    const cachedRaw = await readFile(cacheFile, 'utf8')
    const cachedData = JSON.parse(cachedRaw) as {
      cachedAt?: number
      models?: string[]
    }
    if (
      cachedData.cachedAt &&
      Date.now() - cachedData.cachedAt < MODEL_CACHE_TTL_MS &&
      Array.isArray(cachedData.models) &&
      cachedData.models.length > 0
    ) {
      return Array.from(
        new Set([
          ...cachedData.models,
          ...getCatalogModelsForHarness(harnessId),
        ])
      )
    }
  } catch {
    // Cache miss or unreadable
  }

  const listingCmd = getHarnessModelListingCommand(harnessId)
  const models = new Set<string>()

  if (listingCmd) {
    try {
      const output = await new Promise<string | null>((resolve) => {
        let stdout = ''
        let settled = false
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true
            try {
              child.kill('SIGKILL')
            } catch {}
            resolve(null)
          }
        }, 5000)
        timer.unref?.()

        const path = [
          ...host.pathDirs,
          ...(process.env.PATH?.split(host.pathSeparator) ?? []),
        ]
          .filter(Boolean)
          .join(host.pathSeparator)

        const child = nodeSpawn(listingCmd[0], listingCmd.slice(1), {
          env: { ...process.env, PATH: path, ...profileEnv },
          stdio: ['ignore', 'pipe', 'ignore'],
        })

        child.stdout?.on('data', (d) => {
          stdout += String(d)
        })
        child.on('error', () => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolve(null)
          }
        })
        child.on('exit', (code) => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolve(code === 0 ? stdout : null)
          }
        })
      })

      if (output) {
        for (const m of parseModelsOutput(output)) {
          models.add(m)
        }
      }
    } catch {
      // Model probe failed
    }
  }

  // Also query catalog
  const catalogModels = getCatalogModelsForHarness(harnessId)
  for (const cm of catalogModels) {
    models.add(cm)
  }

  if (models.size === 0) {
    return null
  }

  const modelList = Array.from(models)
  try {
    await mkdir(dirname(cacheFile), { recursive: true, mode: 0o700 })
    await writeFile(
      cacheFile,
      JSON.stringify({ cachedAt: Date.now(), models: modelList }, null, 2),
      { mode: 0o600 }
    )
  } catch {
    // Cache write error should not fail preflight
  }

  return modelList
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
   * one), every profile on the machine for naming the accounts free now, and
   * the readers the step may use. Without it no quota check is made.
   */
  usage?: {
    candidates: UsageCandidate[]
    profiles?: Record<string, LaunchProfileEntry>
    deps: UsageStepDeps
  }
  now?: number
  skipMcp?: boolean
  /** Standalone availability check; launch callers continue through all checks. */
  usageOnly?: boolean
  probes?: {
    probeVersion?: ProbeVersionFn
    probeMcp?: ProbeMcpFn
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
 * Validates that `model` is accepted for `harness` (resolving documented CLI
 * and catalog aliases before checking available/catalog models).
 */
export async function validateHarnessModel(options: {
  harness: HarnessId
  model: string
  account?: string
  host: HostEnvironment
  profileEnv?: Record<string, string>
  listModels?: (
    harnessId: HarnessId,
    account?: string
  ) => Promise<string[] | null>
}): Promise<
  | { ok: true; resolvedModel: string }
  | {
      ok: false
      code: 'invalid-model'
      message: string
      details: Record<string, unknown>
    }
> {
  const availableModels = await resolveHarnessModels(
    options.harness,
    options.account,
    options.host,
    options.listModels,
    options.profileEnv ?? {}
  )
  const resolvedModel = resolveHarnessModelAlias(
    options.harness,
    options.model,
    availableModels
  )
  if (availableModels && availableModels.length > 0) {
    const resolvedLower = resolvedModel.toLowerCase()
    const matches = availableModels.some(
      (m) => m.toLowerCase() === resolvedLower
    )
    if (!matches) {
      const modelsStr = availableModels.join(', ')
      return {
        ok: false,
        code: 'invalid-model',
        message: `${options.harness} has no model "${options.model}". Valid models: ${modelsStr}.`,
        details: {
          harness: options.harness,
          model: options.model,
          validModels: availableModels,
        },
      }
    }
  }
  return { ok: true, resolvedModel }
}

export async function runPreflight(
  options: RunPreflightOptions
): Promise<PreflightResult> {
  let profile = options.profile
  let profileName = options.profileName ?? profile.harness
  const cwd = options.cwd ?? process.cwd()
  const host = options.env ?? hostEnvironmentFromProcess()
  const now = options.now ?? Math.floor(Date.now() / 1000)
  const probes = options.probes ?? {}
  const warnings: string[] = []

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
      if (ws.hasPackageJson && !ws.hasNodeModules) {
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
      if (hasPackageJson && !hasNodeModules) {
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
    }
  }

  // 3. Usage: is there quota for this account and bucket now?
  let chose: string | undefined
  if (options.usage) {
    const usage = await runUsageStep(
      { candidates: usageCandidates ?? [], profiles: options.usage.profiles },
      options.usage.deps
    )
    if (!usage.ok)
      return {
        ok: false,
        code: usage.reason === 'auth' ? 'auth-required' : 'no-quota',
        message: usage.message,
        details: usage.details,
      }
    profile = usage.chosen.profile
    profileName = usage.chosen.name
    if (usage.chose) chose = usage.chose
    if (usage.unverified)
      warnings.push(
        `quota for ${usage.chosen.profile.account ?? usage.chosen.profile.harness} could not be verified; launching anyway`
      )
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
  if (options.usageOnly) return withUsage({ ok: true })
  // T3 profiles launch no local harness; T3 credentials are checked at launch.
  if (profile.runtime === 't3') return withUsage({ ok: true })
  if (options.profile.runtime === 't3') {
    // The step moved a T3 request onto a local profile: its workspace matters now.
    const failure = workspaceFailure()
    if (failure) return failure
  }

  // 4. Access mode check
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

  // 5. Harness availability check
  const probeVersion = probes.probeVersion ?? probeHarnessVersion
  const harnessVersion = await probeVersion(profile.harness as HarnessId, host)
  if (harnessVersion === null) {
    const detail = 'binary not found or exited with failure'
    return {
      ok: false,
      code: 'harness-unavailable',
      message: `${profile.harness} is not installed or did not start (${detail}). Install it or choose another profile.`,
      details: { harness: profile.harness, detail },
    }
  }

  // 6. Auth check
  const signedOutMessage = () =>
    `auth: ${profile.account ?? accountInstance(profile.harness, profile.env ?? {}, host.homeDir) ?? profileName} on ${options.machineLabel ?? hostname()} is signed out`
  if (profile.authCheck && profile.authCheck.length > 0) {
    if (probes.runAuthCheck) {
      const authResult = await probes.runAuthCheck(
        profile.authCheck,
        profile.env ?? {}
      )
      if (!authResult.ok) {
        const detail = authResult.detail ?? 'authCheck exited non-zero'
        return {
          ok: false,
          code: 'auth-required',
          message: signedOutMessage(),
          details: { profile: profileName, harness: profile.harness, detail },
        }
      }
    } else {
      const authCmd = profile.authCheck
      const authExit = await new Promise<{ ok: boolean; detail?: string }>(
        (resolve) => {
          let stderr = ''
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
          child.stderr?.on('data', (d) => {
            stderr = (stderr + String(d)).slice(-500)
          })
          child.on('error', (err) => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve({ ok: false, detail: err.message })
            }
          })
          child.on('exit', (code) => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve(
                code === 0
                  ? { ok: true }
                  : {
                      ok: false,
                      detail:
                        stderr.trim() || `command exited with code ${code}`,
                    }
              )
            }
          })
        }
      )
      if (!authExit.ok) {
        const detail = authExit.detail ?? 'authCheck exited non-zero'
        return {
          ok: false,
          code: 'auth-required',
          message: signedOutMessage(),
          details: { profile: profileName, harness: profile.harness, detail },
        }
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
    listModels: probes.listModels,
  })
  if (!modelCheck.ok) {
    return modelCheck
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

  return withUsage({ ok: true, harnessVersion })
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
        env: process.env,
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
