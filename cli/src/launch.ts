import { spawn as nodeSpawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'

import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { LaunchProjectsClient } from './projects.js'
import { syncHarness } from './sync.js'
import { buildOtlpEnv, describeHarnessTelemetry } from './telemetry.js'

export type PreflightStep = {
  name: string
  ok: boolean
  detail?: string
}

export function workerPrompt(issueId: string, prompt: string): string {
  return `Required worker protocol: Use the existing session in PROJECTS_EXECUTION_ID; do not call session_start. First issue_get ${issueId} with comments. Immediately session_update with your full plan and stage, then update task statuses as work progresses; keep exactly one task in_progress at a time. Use issue_comment for findings or blockers. Submit execution_report_submit with status="final" and result, then session_end with outcome, summary and changedPaths.\n\n${prompt}`
}

export function harnessIdentity(command: string[]): {
  rawModelIdentifier?: string
  rawReasoningEffort?: string
} {
  let rawModelIdentifier: string | undefined
  let rawReasoningEffort: string | undefined
  for (let i = 1; i < command.length; i++) {
    const arg = command[i]!
    if (['-m', '--model'].includes(arg)) rawModelIdentifier = command[++i]
    else if (arg.startsWith('--model=')) rawModelIdentifier = arg.slice(8)
    else if (
      ['--effort', '--thinking', '--variant', '--reasoning-effort'].includes(
        arg
      )
    )
      rawReasoningEffort = command[++i]
    else if (/^--(?:effort|thinking|variant|reasoning-effort)=/.test(arg))
      rawReasoningEffort = arg.slice(arg.indexOf('=') + 1)
    else if (
      (arg === '-c' && basename(command[0] ?? '') !== 'agy') ||
      arg === '--config'
    ) {
      const config = command[++i] ?? ''
      if (config.startsWith('model_reasoning_effort='))
        rawReasoningEffort = config
          .slice('model_reasoning_effort='.length)
          .replace(/^['"]|['"]$/g, '')
    }
  }
  return {
    ...(rawModelIdentifier ? { rawModelIdentifier } : {}),
    ...(rawReasoningEffort ? { rawReasoningEffort } : {}),
  }
}

export type PreflightResult = {
  ok: boolean
  harnessId: HarnessId
  displayName: string
  harnessVersion: string | null
  steps: PreflightStep[]
  ensured: boolean
}

/** Best-effort harness version probe; null means no version CLI (cline). */
export const HARNESS_VERSION_COMMANDS: Record<HarnessId, string[] | null> = {
  claude: ['claude', '--version'],
  codex: ['codex', '--version'],
  opencode: ['opencode', '--version'],
  cline: null,
  agy: ['agy', '--version'],
}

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

export async function runLaunchPreflight(
  host: HostEnvironment,
  harnessId: HarnessId,
  options: { ensure?: boolean; probeVersion?: ProbeVersionFn } = {}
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
    steps.push({ name: 'projects-mcp', ok: true })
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
  runId: string
  parentExecutionId: string
  issueId?: string
  briefId?: string
  role?: string
  capabilities?: string[]
  ttlSeconds?: number
  /** Optional project scope for the pre-registered child observer. */
  projectId?: string
  /** Known native session for adapters/resumed launches; never a launcher ID. */
  externalSessionId?: string
}

export type LaunchRequest = {
  harnessId: HarnessId
  command: string[]
  cwd?: string
  timeoutMs?: number
  extraEnv?: Record<string, string>
  ensure?: boolean
  dryRun?: boolean
  /** Null means explicit degraded (untracked) mode. */
  tracked: TrackedLaunch | null
}

export type SpawnResult = {
  exitCode: number | null
  signal: string | null
  timedOut: boolean
}

export type SpawnFn = (
  command: string[],
  options: {
    cwd?: string
    env: Record<string, string>
    timeoutMs?: number
    /** Fired synchronously after fork with the child pid (or null). */
    onSpawn?: (pid: number | null) => void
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
}

export function defaultSpawn(
  command: string[],
  options: {
    cwd?: string
    env: Record<string, string>
    timeoutMs?: number
    onSpawn?: (pid: number | null) => void
  }
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const [file, ...args] = command
    const child = nodeSpawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: 'inherit',
    })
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
      resolve({ exitCode: null, signal: null, timedOut })
    })
    child.on('exit', (exitCode, signal) => {
      cleanup()
      resolve({ exitCode, signal, timedOut })
    })
  })
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

export async function launchAgent(
  host: HostEnvironment,
  request: LaunchRequest,
  deps: {
    projects?: LaunchProjectsClient
    spawn?: SpawnFn
    probeVersion?: ProbeVersionFn
  } = {}
): Promise<LaunchOutcome> {
  const startedAt = Date.now()
  const spawn = deps.spawn ?? defaultSpawn
  const launchCommand = [...request.command]
  const directHarness = basename(launchCommand[0] ?? '')
  // `agy --help`, verified 2026-10-27: these flags consume the prompt.
  // Locate it explicitly so trailing model/effort flags stay intact.
  if (request.tracked?.issueId && directHarness === 'agy') {
    const promptFlags = [
      '--print',
      '-p',
      '--prompt',
      '--prompt-interactive',
      '-i',
    ]
    const index = launchCommand.findIndex(
      (arg) =>
        promptFlags.includes(arg) ||
        promptFlags.some((flag) => arg.startsWith(`${flag}=`))
    )
    if (index >= 0) {
      const arg = launchCommand[index]!
      const equals = arg.indexOf('=')
      if (equals >= 0)
        launchCommand[index] =
          `${arg.slice(0, equals + 1)}${workerPrompt(request.tracked.issueId, arg.slice(equals + 1))}`
      else if (launchCommand[index + 1])
        launchCommand[index + 1] = workerPrompt(
          request.tracked.issueId,
          launchCommand[index + 1]!
        )
    }
  }
  if (
    request.tracked?.issueId &&
    ['claude', 'codex', 'opencode', 'cline', 'command-code'].includes(
      directHarness
    ) &&
    launchCommand.length > 2 &&
    !launchCommand.at(-1)?.startsWith('-')
  ) {
    const promptIndex = launchCommand.length - 1
    launchCommand[promptIndex] = workerPrompt(
      request.tracked.issueId,
      launchCommand[promptIndex]!
    )
  }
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
    const identity = harnessIdentity(request.command)
    const legacyInput = {
      role: tracked.role ?? 'implementer',
      parentExecutionId: tracked.parentExecutionId,
      harnessKey: request.harnessId,
      ...(identity.rawModelIdentifier
        ? { rawModelIdentifier: identity.rawModelIdentifier }
        : {}),
      briefId: tracked.briefId,
      startedAt: nowSeconds(),
    }
    let created = await projects.createExecution(tracked.runId, {
      ...legacyInput,
      issueId: tracked.issueId,
      ...identity,
    })
    // An API deployed before assigned issues and reasoning effort rejects
    // those fields as unknown; retry with the fields it accepts.
    if (created.error && (tracked.issueId || identity.rawReasoningEffort)) {
      const legacy = await projects.createExecution(tracked.runId, legacyInput)
      if (!legacy.error && legacy.data) {
        created = legacy
        base.warnings.push(
          'Projects API does not accept the assigned issue or reasoning effort yet; the worker shares the Run issue.'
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
    const running = await projects.updateExecution(executionId, {
      status: 'running',
    })
    if (running.error)
      base.warnings.push(`failed to mark execution running: ${running.error}`)
    const issued = await projects.issueDelegationToken(executionId, {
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
    // Telemetry uses a separate ingestion-scoped credential.
    const sessionFlag = launchCommand.indexOf('--session-id')
    const externalSessionId =
      tracked.externalSessionId ??
      (request.harnessId === 'claude' && sessionFlag > 0
        ? (launchCommand[sessionFlag + 1] ?? null)
        : null)
    if (!externalSessionId) {
      base.warnings.push(
        `telemetry unavailable: native session identity is not known before launch`
      )
    } else {
      const registered = await projects.registerObserver({
        executionId,
        adapterInstanceId: executionId,
        projectId: tracked.projectId ?? null,
        externalSessionId,
        harnessKey: request.harnessId,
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
  }

  const injection: Record<string, string> =
    request.tracked !== null && executionId && token
      ? {
          PROJECTS_DELEGATION_TOKEN: token,
          PROJECTS_EXECUTION_ID: executionId,
          PROJECTS_RUN_ID: request.tracked.runId,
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
  try {
    result = await spawn(launchCommand, {
      cwd: request.cwd,
      env: { ...childEnv.env, ...injection },
      timeoutMs: request.timeoutMs,
    })
  } catch (error) {
    spawnError = error instanceof Error ? error.message : String(error)
    result = { exitCode: null, signal: null, timedOut: false }
  }

  const status =
    result.exitCode === 0 && !result.timedOut ? 'completed' : 'failed'
  if (projects && executionId) {
    const terminationReason =
      spawnError ??
      (result.timedOut
        ? `launch timeout after ${request.timeoutMs}ms`
        : result.signal
          ? `terminated by ${result.signal}`
          : result.exitCode === null
            ? 'process failed to start'
            : null)
    const reconciled = await projects.updateExecution(executionId, {
      status,
      exitCode: result.exitCode,
      terminationReason,
      finishedAt: nowSeconds(),
    })
    if (reconciled.error)
      base.warnings.push(`failed to reconcile execution: ${reconciled.error}`)
    if (tokenId) {
      const revoked = await projects.revokeDelegationToken(tokenId)
      if (revoked.error)
        base.warnings.push(
          `failed to revoke delegation token: ${revoked.error}`
        )
    }
    if (observerCredentialId) {
      const revokedObserver =
        await projects.revokeObserverCredential(observerCredentialId)
      if (revokedObserver.error)
        base.warnings.push(
          `failed to revoke observer credential: ${revokedObserver.error}`
        )
    }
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
      (status === 'completed'
        ? null
        : result.timedOut
          ? `command timed out after ${request.timeoutMs}ms`
          : result.exitCode !== null
            ? `command exited with code ${result.exitCode}`
            : 'command failed to start'),
  })
}
