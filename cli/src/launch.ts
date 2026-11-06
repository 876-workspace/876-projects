import { spawn as nodeSpawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { basename, resolve } from 'node:path'
import {
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESSES,
} from '@876/projects/ai-catalog/seed'
import {
  extractHarnessIdentity,
  injectWorkerPrompt,
} from './harnesses/command.js'

import type { AgentSessionOutcome } from '@876/projects/contracts'
import {
  classifyWorkerEnd,
  terminationText,
  type WorkerEnd,
} from './end-reason.js'
import {
  PROJECTS_MCP_SERVER_NAME,
  resolveMcpLaunch,
  type McpLaunch,
} from './canonical.js'
import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import type { DelegationSpec } from './delegation.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { LaunchProjectsClient } from './projects.js'
import { syncHarness } from './sync.js'
import { buildOtlpEnv, describeHarnessTelemetry } from './telemetry.js'

/**
 * Default time a launched worker has to show activity (`connected`) to the
 * Projects server. 30s was too short for real launches (cold harness start,
 * MCP server spawn via npx, hosted API round trips); 240s is the value that
 * was observed to get past it. Used by both `agent run` and `agent delegate`.
 */
export const DEFAULT_STARTUP_TIMEOUT_MS = 240_000

/**
 * Upper bound for the preflight check that the Projects MCP server starts. The
 * launcher script may wait on a rebuild first, so a short bound fails healthy servers.
 */
export const MCP_START_PROBE_TIMEOUT_MS = 90_000

/** Max characters of worker output kept for failure messages. */
export const OUTPUT_TAIL_CHARS = 1500

export type PreflightStep = {
  name: string
  ok: boolean
  detail?: string
}

export function workerPrompt(issueId: string, prompt: string): string {
  return `Use the 876 Projects MCP server and follow its worker instructions. Use the existing session in PROJECTS_EXECUTION_ID and retrieve issue ${issueId} with comments. On forbidden issue access, call access_request and continue independent work while waiting.\n\n${prompt}`
}

export const harnessIdentity = extractHarnessIdentity

export type PreflightResult = {
  ok: boolean
  harnessId: HarnessId
  displayName: string
  harnessVersion: string | null
  steps: PreflightStep[]
  ensured: boolean
}

/** Best-effort harness version probe; null means no version CLI (cline). */
export const HARNESS_VERSION_COMMANDS = Object.fromEntries(
  Object.entries(HARNESS_LAUNCH_PROFILES).map(([id, profile]) => [
    id,
    [profile.binaries[0]!, ...profile.probes.version],
  ])
) as Record<HarnessId, string[]>

export type ProbeMcpFn = (host: HostEnvironment) => Promise<string | null>

export type ProbeVersionFn = (
  harnessId: HarnessId,
  host: HostEnvironment
) => Promise<string | null>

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

/** Remove secret-looking material from text before it is shown or stored. */
export function redactSecrets(
  text: string,
  secretValues: Iterable<string> = []
): string {
  let out = text
  for (const value of secretValues) {
    if (value && value.length >= 6) out = out.split(value).join('[redacted]')
  }
  return out
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]')
    .replace(
      /((?:token|secret|password|credential|api[_-]?key)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi,
      '$1[redacted]'
    )
}

/**
 * Start the configured Projects MCP server and complete an MCP `initialize`
 * handshake within a short bound. Returns null on success or a message naming
 * the failure. The server and its process group are always terminated.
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

export async function runLaunchPreflight(
  host: HostEnvironment,
  harnessId: HarnessId,
  options: {
    ensure?: boolean
    probeVersion?: ProbeVersionFn
    probeMcp?: ProbeMcpFn
  } = {}
): Promise<PreflightResult> {
  const steps: PreflightStep[] = []
  const detections = await discoverHarnesses(host)
  const detection = detections.find((entry) => entry.id === harnessId)
  const displayName = detection?.displayName ?? harnessId
  if (!detection?.installed) {
    steps.push({
      name: 'installed',
      ok: false,
      detail: `${displayName} is not installed`,
    })
    return {
      ok: false,
      harnessId,
      displayName,
      harnessVersion: null,
      steps,
      ensured: false,
    }
  }
  const probe = options.probeVersion ?? probeHarnessVersion
  const harnessVersion = await probe(harnessId, host)
  steps.push({
    name: 'installed',
    ok: true,
    detail: harnessVersion
      ? detection.detail
        ? `${detection.detail} (version ${harnessVersion})`
        : `version ${harnessVersion}`
      : (detection.detail ?? undefined),
  })
  const telemetry = describeHarnessTelemetry(harnessId)
  steps.push({
    name: 'telemetry',
    ok: true,
    detail: `${telemetry.method} — ${telemetry.notes}`,
  })

  if (!HARNESS_LAUNCH_PROFILES[harnessId].mcp) {
    steps.push({
      name: 'projects-mcp',
      ok: true,
      detail:
        'No verified native MCP file integration; launcher tracks process execution only. Worker reporting requires independently configured Projects access.',
    })
    return {
      ok: true,
      harnessId,
      displayName,
      harnessVersion,
      steps,
      ensured: false,
    }
  }

  let mcp = detection.projectsMcp
  let ensured = false
  if (mcp !== 'registered' && options.ensure) {
    const sync = await syncHarness(host, harnessId)
    ensured = sync.action === 'configured'
    if (ensured) {
      const refreshed = await discoverHarnesses(host)
      mcp =
        refreshed.find((entry) => entry.id === harnessId)?.projectsMcp ??
        'missing'
    } else {
      steps.push({
        name: 'mcp-reconcile',
        ok: false,
        detail: sync.detail ?? sync.action,
      })
    }
  }
  if (mcp === 'registered') {
    const startError = await (options.probeMcp ?? probeProjectsMcp)(host)
    steps.push(
      startError
        ? { name: 'projects-mcp', ok: false, detail: startError }
        : { name: 'projects-mcp', ok: true }
    )
  } else {
    steps.push({
      name: 'projects-mcp',
      ok: false,
      detail: options.ensure
        ? 'Projects MCP is not registered for this harness'
        : `Projects MCP is not registered for this harness (rerun with --ensure to reconcile)`,
    })
  }
  return {
    ok: steps.every((step) => step.ok),
    harnessId,
    displayName,
    harnessVersion,
    steps,
    ensured,
  }
}

/**
 * Codex starts stdio MCP servers with a fixed environment allowlist, so the
 * worker's delegation token and checkout never reach the Projects MCP unless
 * named in `env_vars`. Without them the MCP falls back to the host operator
 * credential, losing delegated scoping, comment authorship and docs paths.
 */
export function forwardCodexMcpEnv(
  command: string[],
  names: readonly string[]
): string[] {
  if (basename(command[0] ?? '') !== 'codex' || names.length === 0)
    return [...command]
  const list = names.map((name) => JSON.stringify(name)).join(',')
  return [
    command[0]!,
    '-c',
    `mcp_servers.${PROJECTS_MCP_SERVER_NAME}.env_vars=[${list}]`,
    ...command.slice(1),
  ]
}

/** Orchestrator-side secrets that must never reach a child environment. */
export const STRIPPED_ORCHESTRATOR_VARS = [
  'API_876_SECRET_KEY',
  'PROJECTS_INTERNAL_KEY',
] as const

/** Child-scoped vars the launcher owns; stale values are never inherited. */
export const CHILD_SCOPED_VARS = [
  'PROJECTS_DELEGATION_TOKEN',
  'PROJECTS_EXECUTION_ID',
  'PROJECTS_RUN_ID',
  'PROJECTS_ISSUE_ID',
  'PROJECTS_BRIEF_ID',
  'PROJECTS_CALLER_EXECUTION_ID',
  'PROJECTS_WORKER_PROJECT_ID',
  'PROJECTS_WORKER_RUN_ID',
  'PROJECTS_WORKER_ISSUE_IDS',
  'PROJECTS_HARNESS_SESSION_ID',
  'PROJECTS_EXTERNAL_SESSION_ID',
  'PROJECTS_OBSERVER_ID',
  'PROJECTS_OBSERVER_CREDENTIAL',
  'PROJECTS_SCOPES',
  'CODEX_SESSION_ID',
  'CODEX_THREAD_ID',
] as const

/**
 * Telemetry vars the launcher manages: never inherited from the
 * orchestrator environment (no silent endpoint/credential reuse), but
 * overridable via --env as a diagnostics escape hatch.
 */
export const MANAGED_TELEMETRY_VARS = [
  'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
  'OTEL_EXPORTER_OTLP_HEADERS',
] as const

const RESERVED_CHILD_VARS = new Set<string>([
  ...CHILD_SCOPED_VARS,
  ...STRIPPED_ORCHESTRATOR_VARS,
])

export function buildChildEnv(
  base: Record<string, string | undefined>,
  injection: Record<string, string>,
  extra: Record<string, string> = {}
): { env: Record<string, string>; error: string | null } {
  for (const key of Object.keys(extra)) {
    if (RESERVED_CHILD_VARS.has(key))
      return { env: {}, error: `--env must not override reserved ${key}` }
  }
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined) continue
    if (
      (STRIPPED_ORCHESTRATOR_VARS as readonly string[]).includes(key) ||
      (CHILD_SCOPED_VARS as readonly string[]).includes(key) ||
      (MANAGED_TELEMETRY_VARS as readonly string[]).includes(key)
    )
      continue
    env[key] = value
  }
  return { env: { ...env, ...injection, ...extra }, error: null }
}

export type TrackedLaunch = {
  taskId?: string
  runId: string
  parentExecutionId: string
  issueId?: string
  briefId?: string
  /** Explicit session title; the server falls back to Brief, Task, Issue. */
  title?: string
  role?: string
  capabilities?: string[]
  ttlSeconds?: number
  /** Optional project scope for the pre-registered child observer. */
  projectId?: string
  /** Known native session for adapters/resumed launches; never a launcher ID. */
  externalSessionId?: string
  prepared?: { executionId: string; claim: string }
}

export type LaunchRequest = {
  harnessId: HarnessId
  command: string[]
  cwd?: string
  timeoutMs?: number
  extraEnv?: Record<string, string>
  ensure?: boolean
  dryRun?: boolean
  /** Structured identity takes precedence over parsing the generated command. */
  delegation?: DelegationSpec
  /** Null means explicit degraded (untracked) mode. */
  tracked: TrackedLaunch | null
}

export type SpawnResult = {
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  /** Last bytes of stdout/stderr, only when `captureOutput` was requested. */
  outputTail?: string
}

export type SpawnFn = (
  command: string[],
  options: {
    cwd?: string
    env: Record<string, string>
    timeoutMs?: number
    ignoreStdin?: boolean
    /** Tee stdout/stderr and return a bounded tail in the result. */
    captureOutput?: boolean
    /** Fired synchronously after fork with the child pid (or null). */
    onSpawn?: (pid: number | null) => void
    /** Receives captured stdout chunks before they are teed to the terminal. */
    onStdout?: (chunk: string) => void
  }
) => Promise<SpawnResult>

export type LaunchOutcome = {
  ok: boolean
  executionId: string | null
  degraded: boolean
  dryRun: boolean
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  durationMs: number
  preflight: PreflightResult
  warnings: string[]
  error: string | null
  code?: 'HARNESS_NOT_INSTALLED' | 'MCP_UNAVAILABLE'
}

export function defaultSpawn(
  command: string[],
  options: {
    cwd?: string
    env: Record<string, string>
    timeoutMs?: number
    ignoreStdin?: boolean
    captureOutput?: boolean
    onSpawn?: (pid: number | null) => void
    onStdout?: (chunk: string) => void
  }
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const [file, ...args] = command
    const child = nodeSpawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: [
        options.ignoreStdin ? 'ignore' : 'inherit',
        options.captureOutput ? 'pipe' : 'inherit',
        options.captureOutput ? 'pipe' : 'inherit',
      ],
    })
    let tail = ''
    const tee = (
      source: NodeJS.ReadableStream | null,
      sink: NodeJS.WriteStream,
      onChunk?: (chunk: string) => void
    ) =>
      source?.on('data', (chunk: Buffer | string) => {
        try {
          onChunk?.(String(chunk))
        } catch {
          // Activity parsing must never affect the worker's output stream.
        }
        sink.write(chunk)
        tail = (tail + String(chunk)).slice(-16_000)
      })
    if (options.captureOutput) {
      tee(child.stdout, process.stdout, options.onStdout)
      tee(child.stderr, process.stderr)
    }
    try {
      options.onSpawn?.(child.pid ?? null)
    } catch {
      // A throwing listener must not fail the spawn.
    }
    let timedOut = false
    let escalationTimer: ReturnType<typeof setTimeout> | null = null
    const timer =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            child.kill('SIGTERM')
            escalationTimer = setTimeout(() => child.kill('SIGKILL'), 5000)
            escalationTimer.unref()
          }, options.timeoutMs)
        : null
    const forward = (signal: NodeJS.Signals) => child.kill(signal)
    const onSigint = () => forward('SIGINT')
    const onSigterm = () => forward('SIGTERM')
    process.on('SIGINT', onSigint)
    process.on('SIGTERM', onSigterm)
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (escalationTimer) clearTimeout(escalationTimer)
      process.off('SIGINT', onSigint)
      process.off('SIGTERM', onSigterm)
    }
    child.on('error', () => {
      cleanup()
      resolve({
        exitCode: null,
        signal: null,
        timedOut,
        ...(options.captureOutput ? { outputTail: tail } : {}),
      })
    })
    // Captured output is complete only at 'close'; otherwise resolve on exit.
    child.on(options.captureOutput ? 'close' : 'exit', (exitCode, signal) => {
      cleanup()
      resolve({
        exitCode,
        signal,
        timedOut,
        ...(options.captureOutput ? { outputTail: tail } : {}),
      })
    })
  })
}

/** Short, redacted description of how a worker ended, with a bounded output tail. */
export function exitCause(
  result: SpawnResult,
  timeoutMs: number | undefined,
  secretValues: Iterable<string> = []
): string {
  const cause = result.timedOut
    ? `timed out after ${timeoutMs}ms`
    : result.signal
      ? `terminated by ${result.signal}`
      : result.exitCode === null
        ? 'process failed to start'
        : `exit code ${result.exitCode}`
  const tail = redactSecrets(result.outputTail ?? '', secretValues)
    .trim()
    .slice(-OUTPUT_TAIL_CHARS)
  return ` (${cause})${tail ? `; output tail:\n${tail}` : ''}`
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

export function startDelegationRefresh(
  projects: LaunchProjectsClient,
  tokenId: string,
  parentExecutionId: string,
  ttlSeconds: number,
  expiresAt: number,
  warnings: string[]
): () => Promise<void> {
  if (!projects.refreshDelegationToken) return async () => {}
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<void> | undefined
  const schedule = (delayMs: number) => {
    timer = setTimeout(() => {
      if (stopped) return
      inFlight = (async () => {
        try {
          const result = await projects.refreshDelegationToken!(
            tokenId,
            parentExecutionId,
            ttlSeconds
          )
          if (result.error !== null) {
            warnings.push(`failed to refresh delegation token: ${result.error}`)
            if (!stopped) schedule(30_000)
          } else if (!stopped)
            schedule(
              Math.max(
                1_000,
                (result.data.expiresAt -
                  nowSeconds() -
                  Math.min(300, Math.max(30, ttlSeconds / 5))) *
                  1000
              )
            )
        } catch (error) {
          warnings.push(
            `failed to refresh delegation token: ${error instanceof Error ? error.message : String(error)}`
          )
          if (!stopped) schedule(30_000)
        }
      })()
    }, delayMs)
    timer.unref?.()
  }
  schedule(
    Math.max(
      1_000,
      (expiresAt - nowSeconds() - Math.min(300, Math.max(30, ttlSeconds / 5))) *
        1000
    )
  )
  return async () => {
    stopped = true
    if (timer) clearTimeout(timer)
    await inFlight
  }
}

/** Reconcile and independently revoke both credentials even if an API call throws. */
async function finalizeLaunch(
  projects: LaunchProjectsClient,
  executionId: string,
  tokenId: string | null,
  observerCredentialId: string | null,
  result: SpawnResult,
  terminationReason: string | null,
  warnings: string[],
  status: 'completed' | 'failed' | 'canceled',
  partial: boolean,
  outcome?: AgentSessionOutcome
): Promise<void> {
  const attempt = async (
    label: string,
    action: () => Promise<{ error: string | null }>
  ) => {
    try {
      const response = await action()
      if (response.error) warnings.push(`${label}: ${response.error}`)
    } catch (error) {
      warnings.push(
        `${label}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  if (!partial)
    await attempt('failed to reconcile execution', async () => {
      const response = await projects.updateExecution(executionId, {
        status,
        exitCode: result.exitCode,
        terminationReason,
        ...(outcome ? { outcome } : {}),
        finishedAt: nowSeconds(),
      })
      if (!response.error) return response
      const version = await projects.apiVersion?.().catch(() => 'unknown')
      return { error: `${response.error}; API commit: ${version ?? 'unknown'}` }
    })
  if (tokenId)
    await attempt('failed to revoke delegation token', () =>
      projects.revokeDelegationToken(tokenId)
    )
  if (observerCredentialId)
    await attempt('failed to revoke observer credential', () =>
      projects.revokeObserverCredential(observerCredentialId)
    )
}

export async function launchAgent(
  host: HostEnvironment,
  request: LaunchRequest,
  deps: {
    projects?: LaunchProjectsClient
    spawn?: SpawnFn
    probeVersion?: ProbeVersionFn
    probeMcp?: ProbeMcpFn
    onSpawn?: (pid: number | null, executionId: string | null) => void
    onStdout?: (chunk: string) => void
    /** Supervised workers capture output and record why they ended. */
    supervised?: { startupTimedOut: () => boolean }
  } = {}
): Promise<LaunchOutcome> {
  const startedAt = Date.now()
  const harnessKey = SEED_HARNESSES.find(
    (harness) => harness.launchProfile?.id === request.harnessId
  )!.key
  const spawn = deps.spawn ?? defaultSpawn
  const issueId = request.tracked?.issueId
  const launchCommand = issueId
    ? injectWorkerPrompt(request.command, (prompt) =>
        workerPrompt(issueId, prompt)
      )
    : [...request.command]
  // Only direct, new Claude sessions support choosing a native ID up front.
  // Resume/continue and wrappers must supply their known identity explicitly.
  if (
    request.tracked &&
    request.harnessId === 'claude' &&
    basename(launchCommand[0] ?? '') === 'claude' &&
    !launchCommand.some(
      (arg) =>
        [
          '--session-id',
          '--resume',
          '-r',
          '--continue',
          '-c',
          '--fork-session',
        ].includes(arg) ||
        arg.startsWith('--session-id=') ||
        arg.startsWith('--resume=')
    )
  ) {
    launchCommand.splice(
      1,
      0,
      '--session-id',
      request.tracked.externalSessionId ?? randomUUID()
    )
  }
  // Tracked launches ensure Projects MCP by default; --no-ensure opts
  // out for diagnostics. Degraded launches never touch MCP config.
  const preflight = await runLaunchPreflight(host, request.harnessId, {
    ensure: request.ensure ?? request.tracked !== null,
    probeVersion: deps.probeVersion,
    probeMcp: deps.probeMcp,
  })
  const base = {
    executionId: null as string | null,
    degraded: request.tracked === null,
    dryRun: request.dryRun ?? false,
    exitCode: null as number | null,
    signal: null as string | null,
    timedOut: false,
    preflight,
    warnings: [] as string[],
  }
  const finish = (
    outcome: Omit<LaunchOutcome, 'durationMs'>
  ): LaunchOutcome => ({ ...outcome, durationMs: Date.now() - startedAt })

  if (!preflight.ok)
    return finish({
      ...base,
      ok: false,
      ...(request.delegation
        ? {
            code: preflight.steps.some(
              (step) => step.name === 'installed' && !step.ok
            )
              ? ('HARNESS_NOT_INSTALLED' as const)
              : ('MCP_UNAVAILABLE' as const),
          }
        : {}),
      error:
        preflight.steps.find((step) => !step.ok)?.detail ??
        'delegation preflight failed',
    })
  if (request.dryRun) return finish({ ...base, ok: true, error: null })
  if (request.command.length === 0)
    return finish({ ...base, ok: false, error: 'no command to launch' })

  const childEnv = buildChildEnv(process.env, {}, request.extraEnv)
  if (childEnv.error)
    return finish({ ...base, ok: false, error: childEnv.error })

  let executionId: string | null = null
  let tokenId: string | null = null
  let token: string | null = null
  let tokenExpiresAt: number | null = null
  let observerCredentialId: string | null = null
  let observerInjection: Record<string, string> = {}
  const projects = deps.projects

  if (request.tracked !== null) {
    if (!projects)
      return finish({
        ...base,
        ok: false,
        error: 'tracked launch requires a Projects client',
      })
    const tracked = request.tracked
    const identity = request.delegation
      ? {
          ...(request.delegation.model
            ? { rawModelIdentifier: request.delegation.model }
            : {}),
          ...(request.delegation.effort
            ? { rawReasoningEffort: request.delegation.effort }
            : {}),
        }
      : harnessIdentity(request.command)
    const legacyInput = {
      role: tracked.role ?? 'implementer',
      parentExecutionId: tracked.parentExecutionId,
      harnessKey,
      ...(identity.rawModelIdentifier
        ? { rawModelIdentifier: identity.rawModelIdentifier }
        : {}),
      briefId: tracked.briefId,
      taskId: tracked.taskId,
      ...(tracked.title ? { sessionTitle: tracked.title } : {}),
      startedAt: nowSeconds(),
    }
    let created = tracked.prepared
      ? { data: { id: tracked.prepared.executionId }, error: null }
      : await projects.createExecution(tracked.runId, {
          ...legacyInput,
          issueId: tracked.issueId,
          ...identity,
        })
    // Never discard an explicit issue: that would silently misattribute work.
    // Older APIs may still accept a retry without reasoning effort alone.
    if (created.error && !tracked.issueId && identity.rawReasoningEffort) {
      const legacy = await projects.createExecution(tracked.runId, legacyInput)
      if (!legacy.error && legacy.data) {
        created = legacy
        const version = (await projects.apiVersion?.()) ?? 'unknown'
        base.warnings.push(
          `Projects API does not accept reasoning effort yet. API commit: ${version}.`
        )
      }
    }
    if (created.error || !created.data)
      return finish({
        ...base,
        ok: false,
        error: `failed to create child execution: ${created.error}`,
      })
    executionId = created.data.id
    try {
      const running = await projects.updateExecution(executionId, {
        status: 'running',
      })
      if (running.error)
        base.warnings.push(`failed to mark execution running: ${running.error}`)
      const exchanged =
        tracked.prepared && projects.exchangeClaim
          ? await projects.exchangeClaim(tracked.prepared.claim)
          : null
      if (
        tracked.prepared &&
        (!exchanged?.data ||
          exchanged.data.executionId !== executionId ||
          exchanged.data.runId !== tracked.runId)
      )
        throw new Error(
          `claim exchange failed: ${exchanged?.error ?? 'assignment mismatch'}`
        )
      const issued = tracked.prepared
        ? {
            data: {
              id: exchanged!.data!.tokenId,
              token: exchanged!.data!.token,
              expiresAt: exchanged!.data!.expiresAt,
            },
            error: null,
          }
        : await projects.issueDelegationToken(executionId, {
            ttlSeconds: tracked.ttlSeconds ?? 7200,
            capabilities: tracked.capabilities,
            createdByExecutionId: tracked.parentExecutionId,
          })
      if (issued.error || !issued.data) {
        await projects.updateExecution(executionId, {
          status: 'failed',
          terminationReason: `delegation token issuance failed: ${issued.error}`,
          finishedAt: nowSeconds(),
        })
        return finish({
          ...base,
          executionId,
          ok: false,
          error: `failed to issue delegation token: ${issued.error}`,
        })
      }
      tokenId = issued.data.id
      token = issued.data.token
      tokenExpiresAt = issued.data.expiresAt
      // Telemetry uses a separate ingestion-scoped credential.
      const sessionFlag = launchCommand.indexOf('--session-id')
      const externalSessionId =
        tracked.externalSessionId ??
        (request.harnessId === 'claude' && sessionFlag > 0
          ? (launchCommand[sessionFlag + 1] ?? null)
          : null)
      if (!externalSessionId) {
        base.warnings.push(
          `telemetry unavailable: native session identity is not known before launch; bind an observer after the harness reports its session ID`
        )
      } else {
        const registered = await projects.registerObserver({
          executionId,
          adapterInstanceId: executionId,
          projectId: tracked.projectId ?? null,
          externalSessionId,
          harnessKey,
          harnessVersion: preflight.harnessVersion,
        })
        if (registered.error || !registered.data) {
          base.warnings.push(
            `telemetry unavailable: observer registration failed: ${registered.error}`
          )
        } else {
          const minted = await projects.mintObserverCredential(
            registered.data.id,
            {
              ttlSeconds: tracked.ttlSeconds ?? 7200,
            }
          )
          if (minted.error || !minted.data) {
            base.warnings.push(
              `telemetry unavailable: observer credential mint failed: ${minted.error}`
            )
          } else {
            observerCredentialId = minted.data.id
            observerInjection = {
              PROJECTS_OBSERVER_ID: registered.data.id,
              PROJECTS_OBSERVER_CREDENTIAL: minted.data.token,
              PROJECTS_EXTERNAL_SESSION_ID: externalSessionId,
            }
            if (
              describeHarnessTelemetry(request.harnessId).method === 'otlp-env'
            ) {
              observerInjection = {
                ...observerInjection,
                ...buildOtlpEnv(
                  projects.runtimeOtlpEndpoint(),
                  minted.data.token
                ),
              }
            }
          }
        }
      }
    } catch (error) {
      const reason = `launch preparation failed: ${error instanceof Error ? error.message : String(error)}`
      await finalizeLaunch(
        projects,
        executionId,
        tokenId,
        observerCredentialId,
        { exitCode: null, signal: null, timedOut: false },
        reason,
        base.warnings,
        'failed',
        false
      )
      return finish({ ...base, executionId, ok: false, error: reason })
    }
  }

  const injection: Record<string, string> =
    request.tracked !== null && executionId && token
      ? {
          PROJECTS_DELEGATION_TOKEN: token,
          PROJECTS_EXECUTION_ID: executionId,
          PROJECTS_RUN_ID: request.tracked.runId,
          INIT_CWD: resolve(request.cwd ?? process.cwd()),
          ...(request.tracked.issueId
            ? { PROJECTS_ISSUE_ID: request.tracked.issueId }
            : {}),
          ...(request.tracked.briefId
            ? { PROJECTS_BRIEF_ID: request.tracked.briefId }
            : {}),
          ...observerInjection,
        }
      : {}
  let result: SpawnResult
  let spawnError: string | null = null
  const stopRefresh =
    projects && tokenId && tokenExpiresAt && request.tracked?.parentExecutionId
      ? startDelegationRefresh(
          projects,
          tokenId,
          request.tracked.parentExecutionId,
          request.tracked.ttlSeconds ?? 7200,
          tokenExpiresAt,
          base.warnings
        )
      : async () => {}
  try {
    const childCommand =
      request.harnessId === 'codex'
        ? forwardCodexMcpEnv(launchCommand, Object.keys(injection))
        : launchCommand
    if (
      deps.supervised &&
      request.harnessId === 'codex' &&
      childCommand[1] === 'exec' &&
      !childCommand.includes('--json')
    )
      childCommand.splice(2, 0, '--json')
    result = await spawn(childCommand, {
      cwd: request.cwd,
      env: { ...childEnv.env, ...injection },
      timeoutMs: request.timeoutMs,
      captureOutput:
        Boolean(deps.supervised) ||
        (request.tracked !== null &&
          !process.stdout.isTTY &&
          !process.stderr.isTTY),
      ignoreStdin:
        request.harnessId === 'codex' &&
        launchCommand.includes('exec') &&
        !launchCommand.includes('-'),
      onSpawn: (pid) => deps.onSpawn?.(pid, executionId),
      onStdout: deps.onStdout,
    })
  } catch (error) {
    spawnError = error instanceof Error ? error.message : String(error)
    result = { exitCode: null, signal: null, timedOut: false }
  } finally {
    await stopRefresh()
  }

  const secretValues = Object.entries({ ...childEnv.env, ...injection })
    .filter(([key]) => /TOKEN|SECRET|CREDENTIAL|PASSWORD|API_?KEY/i.test(key))
    .map(([, value]) => value)
  let status: 'completed' | 'failed' =
    result.exitCode === 0 && !result.timedOut ? 'completed' : 'failed'
  let executionStatus: 'completed' | 'failed' | 'canceled' | null = null
  let reportFailure: string | null = null
  let endOutcome: AgentSessionOutcome | undefined
  if (projects && executionId) {
    let partial = false
    try {
      const report = await projects.finalReport(executionId)
      partial = report.data?.result === 'partial'
      if (report.error || !report.data || report.data.result !== 'completed') {
        status = 'failed'
        reportFailure =
          report.error ??
          (report.data
            ? `final report result: ${report.data.result}${report.data.summary ? `: ${report.data.summary}` : ''}`
            : `worker exited without a final report${exitCause(result, request.timeoutMs, secretValues)}`)
      }
    } catch (error) {
      status = 'failed'
      reportFailure = error instanceof Error ? error.message : String(error)
    }
    let supervisedEnd: WorkerEnd | null = null
    if (deps.supervised) {
      let reportResult: string | null = null
      try {
        reportResult =
          (await projects.finalReport(executionId)).data?.result ?? null
      } catch {
        reportResult = null
      }
      supervisedEnd = classifyWorkerEnd({
        exitCode: spawnError ? null : result.exitCode,
        signal: result.signal,
        timedOut: result.timedOut,
        startupTimedOut: deps.supervised.startupTimedOut(),
        reportResult,
        outputTail: result.outputTail ?? '',
      })
      // A supervised final completed report is the worker's own word,
      // whatever the exit code.
      if (supervisedEnd.reason === 'completed') {
        status = 'completed'
        reportFailure = null
      } else if (supervisedEnd.outcome !== 'completed') status = 'failed'
      endOutcome = supervisedEnd.outcome
      // Same mapping as session_end: handed_off is a completed Execution.
      executionStatus =
        supervisedEnd.outcome === 'cancelled'
          ? 'canceled'
          : supervisedEnd.outcome === 'failed'
            ? 'failed'
            : 'completed'
    }
    const terminationReason =
      (supervisedEnd && terminationText(supervisedEnd)) ??
      spawnError ??
      reportFailure ??
      (result.timedOut
        ? `launch timeout after ${request.timeoutMs}ms`
        : result.signal
          ? `terminated by ${result.signal}`
          : result.exitCode === null
            ? 'process failed to start'
            : null)
    await finalizeLaunch(
      projects,
      executionId,
      tokenId,
      observerCredentialId,
      result,
      terminationReason,
      base.warnings,
      executionStatus ?? status,
      partial,
      endOutcome
    )
  }

  return finish({
    ...base,
    executionId,
    ok: status === 'completed',
    exitCode: result.exitCode,
    signal: result.signal,
    timedOut: result.timedOut,
    error:
      spawnError ??
      reportFailure ??
      (status === 'completed'
        ? null
        : result.timedOut
          ? `command timed out after ${request.timeoutMs}ms`
          : result.exitCode !== null
            ? `command exited with code ${result.exitCode}`
            : 'command failed to start'),
  })
}
