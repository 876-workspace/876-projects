import { spawn as nodeSpawn } from 'node:child_process'

import type { HostEnvironment } from './env.js'
import type { HarnessId } from './harness.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { LaunchProjectsClient } from './projects.js'
import { syncHarness } from './sync.js'

export type PreflightStep = {
  name: string
  ok: boolean
  detail?: string
}

export type PreflightResult = {
  ok: boolean
  harnessId: HarnessId
  displayName: string
  steps: PreflightStep[]
  ensured: boolean
}

export async function runLaunchPreflight(
  host: HostEnvironment,
  harnessId: HarnessId,
  options: { ensure?: boolean } = {}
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
    return { ok: false, harnessId, displayName, steps, ensured: false }
  }
  steps.push({ name: 'installed', ok: true, detail: detection.detail })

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
      (CHILD_SCOPED_VARS as readonly string[]).includes(key)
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
  options: { cwd?: string; env: Record<string, string>; timeoutMs?: number }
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
  options: { cwd?: string; env: Record<string, string>; timeoutMs?: number }
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const [file, ...args] = command
    const child = nodeSpawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: 'inherit',
    })
    let timedOut = false
    const timer =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            child.kill('SIGTERM')
            setTimeout(() => child.kill('SIGKILL'), 5000).unref()
          }, options.timeoutMs)
        : null
    const forward = (signal: NodeJS.Signals) => child.kill(signal)
    const onSigint = () => forward('SIGINT')
    const onSigterm = () => forward('SIGTERM')
    process.on('SIGINT', onSigint)
    process.on('SIGTERM', onSigterm)
    child.on('error', () => {
      if (timer) clearTimeout(timer)
      process.off('SIGINT', onSigint)
      process.off('SIGTERM', onSigterm)
      resolve({ exitCode: null, signal: null, timedOut })
    })
    child.on('exit', (exitCode, signal) => {
      if (timer) clearTimeout(timer)
      process.off('SIGINT', onSigint)
      process.off('SIGTERM', onSigterm)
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
  deps: { projects?: LaunchProjectsClient; spawn?: SpawnFn } = {}
): Promise<LaunchOutcome> {
  const startedAt = Date.now()
  const spawn = deps.spawn ?? defaultSpawn
  const preflight = await runLaunchPreflight(host, request.harnessId, {
    ensure: request.ensure,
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

  let executionId: string | null = null
  let tokenId: string | null = null
  let token: string | null = null
  const projects = deps.projects

  if (request.tracked !== null) {
    if (!projects)
      return finish({
        ...base,
        ok: false,
        error: 'tracked launch requires a Projects client',
      })
    const tracked = request.tracked
    const created = await projects.createExecution(tracked.runId, {
      role: tracked.role ?? 'implementer',
      parentExecutionId: tracked.parentExecutionId,
      harnessKey: request.harnessId,
      briefId: tracked.briefId,
      startedAt: nowSeconds(),
    })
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
        }
      : {}
  const childEnv = buildChildEnv(process.env, injection, request.extraEnv)
  if (childEnv.error) {
    if (projects && executionId)
      await projects.updateExecution(executionId, {
        status: 'failed',
        terminationReason: childEnv.error,
        finishedAt: nowSeconds(),
      })
    return finish({
      ...base,
      executionId,
      ok: false,
      error: childEnv.error,
    })
  }

  const result = await spawn(request.command, {
    cwd: request.cwd,
    env: childEnv.env,
    timeoutMs: request.timeoutMs,
  })

  const status =
    result.exitCode === 0 && !result.timedOut ? 'completed' : 'failed'
  if (projects && executionId) {
    const terminationReason = result.timedOut
      ? `launch timeout after ${request.timeoutMs}ms`
      : result.signal
        ? `terminated by ${result.signal}`
        : result.exitCode === null
          ? 'process failed to start'
          : null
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
  }

  return finish({
    ...base,
    executionId,
    ok: status === 'completed',
    exitCode: result.exitCode,
    signal: result.signal,
    timedOut: result.timedOut,
    error:
      status === 'completed'
        ? null
        : result.timedOut
          ? `command timed out after ${request.timeoutMs}ms`
          : result.exitCode !== null
            ? `command exited with code ${result.exitCode}`
            : 'command failed to start',
  })
}
