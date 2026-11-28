import { execFile as nodeExecFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, mkdir, rm } from 'node:fs/promises'
import { constants } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { processStartTime } from '@876/projects/agent-lineage'
import {
  buildRemoteHeavyPnpmArgs,
  commitShaSchema,
  DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS,
  DEFAULT_SCRIPT_JOB_CLASS,
  MAX_DAEMON_OUTPUT_TAIL_CHARS,
  MAX_REMOTE_HEAVY_MAX_WAIT_MS,
  REMOTE_HEAVY_CLASSES,
  REMOTE_HEAVY_SCRIPTS,
  remoteHeavyJobClassSchema,
  remoteHeavyScriptSchema,
  remoteHeavyTargetSchema,
  workspaceFilterSchema,
  type HeavyJobPayload,
  type RemoteHeavyJobClass,
  type RemoteHeavyScript,
} from '@876/projects/agent-daemon'

import { nonInteractiveGitEnv } from './git-env.js'
import { machineConfig, warmCheckouts } from './machine.js'
import { managedCommand, settleManagedGroup, terminateGroup } from './processes.js'
import { HeavyQueue } from './queue.js'

const execFile = promisify(nodeExecFile)

export {
  DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS,
  DEFAULT_SCRIPT_JOB_CLASS,
  MAX_DAEMON_OUTPUT_TAIL_CHARS,
  MAX_REMOTE_HEAVY_MAX_WAIT_MS,
  REMOTE_HEAVY_CLASSES,
  REMOTE_HEAVY_SCRIPTS,
  type RemoteHeavyJobClass,
  type RemoteHeavyScript,
}

export const DEFAULT_REMOTE_JOB_TIMEOUT_MS = 30 * 60_000
export const HEAVY_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/

const COMMIT_REF_HEX_PATTERN = /^[0-9a-f]{7,64}$/i
const CONTROL_OR_SHELL_META = /[\0\r\n\t\s;|&$`(){}<>'"\\~!*?]/
const MAX_TARGETS = 20
const MAX_ERROR_CHARS = 1_000
const GIT_TIMEOUT_MS = 60_000
const QUEUE_POLL_MS = 250

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type RemoteHeavyCommandSpec = {
  script: RemoteHeavyScript
  workspaceFilter: string | null
  targets: string[]
}

export type RemoteHeavyJobRequest = {
  id: string
  repositoryUrl: string
  repositoryId?: string | null
  commitSha: string
  script: RemoteHeavyScript
  workspaceFilter?: string | null
  targets?: readonly string[]
  key: string
  jobClass?: RemoteHeavyJobClass
  maxWaitMs?: number
  timeoutMs?: number
}

export type RemoteHeavyJobOutcome = {
  status: 'succeeded' | 'failed' | 'busy' | 'cancelled'
  exitCode: number
  busy: boolean
  outputTail: string
  worktreeRemoved: boolean
  error?: string
}

export type RemoteHeavyJobContext = {
  homeDir: string
  queue: HeavyQueue
  roots?: string[]
  repositories?: readonly { id: string; url: string | null }[]
  worktreesDir?: string
  signal?: AbortSignal
  waitPollMs?: number
  defaultTimeoutMs?: number
  outputTailLimit?: number
  onStarted?: () => Promise<void> | void
  log?: (message: string) => void
}

function assertNoHiddenSegments(token: string, label: string) {
  if (CONTROL_OR_SHELL_META.test(token) || token.includes('..')) {
    throw new Error(`Invalid ${label}`)
  }
  const segments = token.split('/')
  if (
    segments.some(
      (segment) =>
        segment.length === 0 || (segment.startsWith('.') && segment !== '.')
    )
  ) {
    throw new Error(`Invalid ${label}: unsafe path segment`)
  }
}

/** Validate a full Git commit SHA (40-char SHA-1 or 64-char SHA-256 hex). */
export function validateCommitSha(sha: string): string {
  const parsed = commitShaSchema.safeParse(sha)
  if (!parsed.success) {
    throw new Error('Invalid commit SHA: expected full 40- or 64-character hex hash')
  }
  return parsed.data
}

/** Validate a pnpm workspace filter without parent traversal or shell metacharacters. */
export function validateWorkspaceFilter(token: string): string {
  const parsed = workspaceFilterSchema.safeParse(token)
  if (!parsed.success) {
    throw new Error(`Invalid workspace filter: ${token}`)
  }
  assertNoHiddenSegments(parsed.data, 'workspace filter')
  return parsed.data
}

/** Validate a positional test target filter without leading flags, traversal, or metacharacters. */
export function validateRemoteTarget(target: string): string {
  const parsed = remoteHeavyTargetSchema.safeParse(target)
  if (!parsed.success) {
    throw new Error(`Invalid test target filter: ${target}`)
  }
  assertNoHiddenSegments(parsed.data, 'test target filter')
  return parsed.data
}

/** Validate and normalize a structured remote heavy command specification. */
export function validateRemoteHeavyCommandSpec(input: {
  script: string
  workspaceFilter?: string | null
  targets?: readonly string[]
}): RemoteHeavyCommandSpec {
  const scriptParsed = remoteHeavyScriptSchema.safeParse(input.script)
  if (!scriptParsed.success) {
    throw new Error('Remote heavy jobs only allow root scripts: typecheck, test, or build')
  }
  const script = scriptParsed.data
  const workspaceFilter =
    input.workspaceFilter !== undefined && input.workspaceFilter !== null
      ? validateWorkspaceFilter(input.workspaceFilter)
      : null
  const rawTargets = input.targets ?? []
  if (rawTargets.length > 0 && script !== 'test') {
    throw new Error('Extra target filters are only allowed with the test script')
  }
  if (rawTargets.length > MAX_TARGETS) {
    throw new Error(`Too many test target filters (maximum ${MAX_TARGETS})`)
  }
  const targets = rawTargets.map((target) => validateRemoteTarget(target))
  return { script, workspaceFilter, targets }
}

/** Parse a CLI command vector into a validated root script specification. */
export function parseRemoteHeavyCommand(
  command: readonly string[]
): RemoteHeavyCommandSpec {
  if (command.length === 0) {
    throw new Error('Remote heavy command cannot be empty')
  }
  let index = 0
  let usesPnpm = false
  if (command[0] === 'pnpm') {
    usesPnpm = true
    index = 1
  }
  let workspaceFilter: string | null = null
  while (index < command.length) {
    const token = command[index]!
    let rawFilter: string | undefined
    if (token === '--filter' || token === '-F') {
      rawFilter = command[index + 1]
      if (!rawFilter) throw new Error(`Missing value for ${token}`)
      index += 2
    } else if (token.startsWith('--filter=')) {
      rawFilter = token.slice('--filter='.length)
      index += 1
    } else if (token.startsWith('-F=')) {
      rawFilter = token.slice('-F='.length)
      index += 1
    } else {
      break
    }
    if (workspaceFilter !== null) {
      throw new Error('Only one --filter workspace filter is allowed for remote heavy jobs')
    }
    workspaceFilter = rawFilter
  }
  if (usesPnpm && command[index] === 'run') {
    index += 1
  }
  const script = command[index]
  if (!script) {
    throw new Error('Remote heavy command must specify typecheck, test, or build')
  }
  index += 1
  const tail = command.slice(index)
  const extraArgs = tail[0] === '--' ? tail.slice(1) : tail
  return validateRemoteHeavyCommandSpec({ script, workspaceFilter, targets: extraArgs })
}

/** Reconstruct the safe pnpm argv vector for an allowlisted remote heavy payload. */
export function buildRemoteHeavyCommandArgv(spec: RemoteHeavyCommandSpec): string[] {
  const validated = validateRemoteHeavyCommandSpec(spec)
  const payload: HeavyJobPayload = {
    repositoryId: null,
    repositoryUrl: 'https://example.invalid/repo.git',
    commitSha: '0'.repeat(40),
    script: validated.script,
    jobClass: DEFAULT_SCRIPT_JOB_CLASS[validated.script],
    workspaceFilter: validated.workspaceFilter,
    targets: validated.targets,
    key: `remote:${validated.script}`,
    maxWaitMs: DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS,
  }
  return ['pnpm', ...buildRemoteHeavyPnpmArgs(payload)]
}

async function execGit(
  args: string[],
  cwd: string,
  timeoutMs = GIT_TIMEOUT_MS
): Promise<string> {
  const result = await execFile('git', args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 2 * 1024 * 1024,
    env: nonInteractiveGitEnv(),
  })
  return result.stdout.trim()
}

/** Fetch origin and verify that commitSha exists on refs/remotes/origin. */
export async function verifyCommitOnOrigin(
  checkoutPath: string,
  commitSha: string,
  timeoutMs = GIT_TIMEOUT_MS
): Promise<string> {
  const normalizedSha = validateCommitSha(commitSha)
  await execGit(['fetch', '--quiet', '--prune', 'origin'], checkoutPath, timeoutMs)
  let refs: string
  try {
    refs = await execGit(
      ['for-each-ref', '--count=1', '--contains', normalizedSha, 'refs/remotes/origin'],
      checkoutPath,
      timeoutMs
    )
  } catch {
    throw new Error(`Commit ${normalizedSha} does not exist on remote origin`)
  }
  if (!refs) {
    throw new Error(`Commit ${normalizedSha} does not exist on remote origin`)
  }
  return normalizedSha
}

/** Inspect local repository at cwd, resolve full commit SHA, and verify it exists on origin. */
export async function inspectLocalRepoCommit(
  cwd: string,
  requestedCommit?: string
): Promise<{ repoRoot: string; repositoryUrl: string; commitSha: string }> {
  if (requestedCommit !== undefined && !COMMIT_REF_HEX_PATTERN.test(requestedCommit)) {
    throw new Error('Invalid --commit SHA: expected 7-64 hex characters')
  }
  const repoRoot = await execGit(['rev-parse', '--show-toplevel'], cwd)
  const target = requestedCommit ? `${requestedCommit}^{commit}` : 'HEAD^{commit}'
  const commitSha = validateCommitSha(await execGit(['rev-parse', '--verify', target], repoRoot))
  const repositoryUrl = await execGit(['remote', 'get-url', 'origin'], repoRoot)
  if (!repositoryUrl) {
    throw new Error('Git remote origin is not configured')
  }
  await verifyCommitOnOrigin(repoRoot, commitSha)
  return { repoRoot, repositoryUrl, commitSha }
}

function appendBoundedTail(current: string, chunk: Buffer | string, limit: number): string {
  const combined = current + String(chunk)
  return combined.length <= limit ? combined : combined.slice(-limit)
}

function truncateError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.trim().slice(0, MAX_ERROR_CHARS)
}

function sanitizeWorktreeSegment(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'job'
  return `${safe}-${randomUUID().slice(0, 8)}`
}

function validateRemoteKey(key: string): string {
  if (typeof key !== 'string' || !HEAVY_KEY_PATTERN.test(key) || key.includes('..')) {
    throw new Error('Invalid heavy key')
  }
  return key
}

function validateSafeRepositoryUrl(url: string): string {
  if (
    typeof url !== 'string' ||
    !url ||
    url.length > 500 ||
    url.startsWith('-') ||
    url.includes('..') ||
    CONTROL_OR_SHELL_META.test(url)
  ) {
    throw new Error('Invalid repository URL')
  }
  return url
}

function clampDuration(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

async function resolveWarmCheckout(
  request: RemoteHeavyJobRequest,
  context: RemoteHeavyJobContext
): Promise<string | null> {
  const roots = context.roots ?? (await machineConfig(context.homeDir)).roots
  const candidates: { id: string; url: string | null }[] = []
  if (request.repositoryUrl) {
    candidates.push({ id: request.repositoryId ?? 'requested', url: request.repositoryUrl })
  }
  if (request.repositoryId && context.repositories) {
    const matched = context.repositories.find((repo) => repo.id === request.repositoryId)
    if (matched?.url) candidates.push(matched)
  }
  if (candidates.length === 0) return null
  const found = await warmCheckouts(roots, candidates)
  if (found.length === 0) return null
  for (const checkout of found) {
    const gitStat = await lstat(join(checkout.path, '.git')).catch(() => null)
    if (gitStat?.isDirectory()) return checkout.path
  }
  return found[0]!.path
}

function formatBusyReason(status: {
  reason?: string
  holder?: { key: string; who?: string }
}): string {
  const detail = status.reason ?? 'host busy'
  if (!status.holder) return `Remote host busy: ${detail}`
  return `Remote host busy: ${detail} (holder ${status.holder.key}${status.holder.who ? `, ${status.holder.who}` : ''})`.slice(
    0,
    MAX_ERROR_CHARS
  )
}

async function spawnManagedProcess(
  command: string[],
  options: {
    cwd: string
    queue: HeavyQueue
    queueJobId: string
    timeoutMs: number
    outputTailLimit: number
    initialOutput?: string
    signal?: AbortSignal
  }
): Promise<{ exitCode: number; outputTail: string; cancelled?: boolean; error?: string }> {
  const [file, ...args] = managedCommand(command)
  if (!file) {
    return {
      exitCode: 1,
      outputTail: options.initialOutput ?? '',
      error: 'Empty command',
    }
  }
  let outputTail = options.initialOutput ?? ''
  let timedOut = false
  let aborted = Boolean(options.signal?.aborted)
  let cancelTermination: (() => void) | undefined

  const child = spawn(file, args, {
    cwd: options.cwd,
    shell: false,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, EIGHT76_HEAVY_ACTIVE: '1' },
  })

  const stopChild = () => {
    if (child.pid && !cancelTermination) {
      cancelTermination = terminateGroup(child.pid)
    }
  }

  if (child.pid) {
    const startTime = await processStartTime(child.pid).catch(() => null)
    if (startTime) {
      await options.queue.started(options.queueJobId, child.pid, startTime)
    }
  }

  if (aborted) stopChild()
  const onAbort = () => {
    aborted = true
    stopChild()
  }
  options.signal?.addEventListener('abort', onAbort, { once: true })

  const timer = setTimeout(() => {
    timedOut = true
    stopChild()
  }, options.timeoutMs)
  timer.unref?.()

  child.stdout?.on('data', (chunk) => {
    outputTail = appendBoundedTail(outputTail, chunk, options.outputTailLimit)
  })
  child.stderr?.on('data', (chunk) => {
    outputTail = appendBoundedTail(outputTail, chunk, options.outputTailLimit)
  })

  let exitCode = 1
  let spawnError: string | undefined
  try {
    exitCode = await new Promise<number>((resolve) => {
      child.once('error', (error) => {
        spawnError = error.message
        outputTail = appendBoundedTail(
          outputTail,
          `\n${error.message}\n`,
          options.outputTailLimit
        )
        resolve(127)
      })
      child.once('exit', (code, signal) => {
        const signalNumber = signal ? constants.signals[signal] : undefined
        resolve(code ?? (signalNumber ? 128 + signalNumber : 1))
      })
    })
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
    cancelTermination?.()
    if (child.pid) await settleManagedGroup(child.pid)
  }

  if (aborted) {
    return {
      exitCode: 130,
      cancelled: true,
      outputTail,
      error: 'Remote heavy job aborted',
    }
  }
  if (timedOut) {
    return {
      exitCode: 124,
      outputTail,
      error: `Remote heavy job timed out after ${options.timeoutMs}ms`,
    }
  }
  if (spawnError) {
    return { exitCode, outputTail, error: spawnError.slice(0, MAX_ERROR_CHARS) }
  }
  return { exitCode, outputTail }
}

/**
 * Execute an allowlisted remote heavy job in an isolated detached git worktree under local
 * HeavyQueue admission and OOM guardrails, always removing the worktree before returning.
 */
export async function runRemoteHeavyJob(
  request: RemoteHeavyJobRequest,
  context: RemoteHeavyJobContext
): Promise<RemoteHeavyJobOutcome> {
  let commitSha: string
  let spec: RemoteHeavyCommandSpec
  let key: string
  let jobClass: RemoteHeavyJobClass
  try {
    validateSafeRepositoryUrl(request.repositoryUrl)
    commitSha = validateCommitSha(request.commitSha)
    spec = validateRemoteHeavyCommandSpec({
      script: request.script,
      workspaceFilter: request.workspaceFilter,
      targets: request.targets,
    })
    key = validateRemoteKey(request.key)
    const parsedClass = remoteHeavyJobClassSchema.safeParse(
      request.jobClass ?? DEFAULT_SCRIPT_JOB_CLASS[spec.script]
    )
    if (!parsedClass.success) {
      throw new Error('Remote heavy jobs only support check, test, or build classes')
    }
    jobClass = parsedClass.data
  } catch (error) {
    return {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: '',
      worktreeRemoved: true,
      error: truncateError(error),
    }
  }

  const maxWaitMs = clampDuration(
    request.maxWaitMs,
    DEFAULT_REMOTE_HEAVY_MAX_WAIT_MS,
    1_000,
    MAX_REMOTE_HEAVY_MAX_WAIT_MS
  )
  const timeoutMs = clampDuration(
    request.timeoutMs,
    context.defaultTimeoutMs ?? DEFAULT_REMOTE_JOB_TIMEOUT_MS,
    1_000,
    3_600_000
  )
  const waitPollMs = Math.max(20, context.waitPollMs ?? QUEUE_POLL_MS)
  const outputTailLimit = Math.min(
    MAX_DAEMON_OUTPUT_TAIL_CHARS,
    Math.max(512, context.outputTailLimit ?? MAX_DAEMON_OUTPUT_TAIL_CHARS)
  )

  let checkoutPath: string | null
  try {
    checkoutPath = await resolveWarmCheckout(request, context)
  } catch (error) {
    return {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: '',
      worktreeRemoved: true,
      error: truncateError(error),
    }
  }
  if (!checkoutPath) {
    return {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: '',
      worktreeRemoved: true,
      error: truncateError(
        `No matching warm checkout found on this machine for ${request.repositoryUrl}`
      ),
    }
  }

  try {
    await verifyCommitOnOrigin(checkoutPath, commitSha)
  } catch (error) {
    return {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: '',
      worktreeRemoved: true,
      error: truncateError(error),
    }
  }

  const ownerStartTime = await processStartTime(process.pid).catch(() => null)
  if (!ownerStartTime) {
    return {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: '',
      worktreeRemoved: true,
      error: 'Cannot identify daemon process start time',
    }
  }

  const argv = buildRemoteHeavyCommandArgv(spec)
  const waitStartedAt = Date.now()
  let queueJobId: string | undefined
  let admitted = false
  let worktreeCreated = false
  let worktreeRemoved = true
  const worktreesBase =
    context.worktreesDir ?? join(context.homeDir, '.876', 'worktrees')
  const worktreeDir = join(worktreesBase, sanitizeWorktreeSegment(request.id))
  let outcome: Omit<RemoteHeavyJobOutcome, 'worktreeRemoved'> = {
    status: 'failed',
    exitCode: 1,
    busy: false,
    outputTail: '',
  }

  try {
    let status = await context.queue.enqueue({
      jobClass,
      key,
      maxWaitMs,
      ownerPid: process.pid,
      ownerStartTime,
      provenance: 'queued',
      command: argv.join(' '),
    })
    queueJobId = status.id
    const deadline = waitStartedAt + maxWaitMs
    while (
      status.state === 'queued' &&
      !context.signal?.aborted &&
      Date.now() < deadline
    ) {
      await sleep(Math.min(waitPollMs, Math.max(1, deadline - Date.now())))
      status = await context.queue.status(queueJobId)
    }

    if (context.signal?.aborted && status.state !== 'admitted') {
      return {
        status: 'cancelled',
        exitCode: 130,
        busy: false,
        outputTail: '',
        worktreeRemoved: true,
        error: 'Remote heavy job cancelled before admission',
      }
    }

    if (status.state !== 'admitted') {
      return {
        status: 'busy',
        exitCode: 75,
        busy: true,
        outputTail: '',
        worktreeRemoved: true,
        error: formatBusyReason(status),
      }
    }
    admitted = true

    if (context.signal?.aborted) {
      return {
        status: 'cancelled',
        exitCode: 130,
        busy: false,
        outputTail: '',
        worktreeRemoved: true,
        error: 'Remote heavy job cancelled',
      }
    }

    await context.onStarted?.()

    await mkdir(worktreesBase, { recursive: true })
    await execGit(['worktree', 'add', '--detach', worktreeDir, commitSha], checkoutPath)
    worktreeCreated = true
    worktreeRemoved = false

    let outputTail = ''
    let installFailed = false
    const hasPackageJson = existsSync(join(worktreeDir, 'package.json'))
    const hasLockfile = existsSync(join(worktreeDir, 'pnpm-lock.yaml'))
    const hasNodeModules = existsSync(join(worktreeDir, 'node_modules'))
    if (hasPackageJson && hasLockfile && !hasNodeModules) {
      const installResult = await spawnManagedProcess(
        ['pnpm', 'install', '--frozen-lockfile', '--prefer-offline'],
        {
          cwd: worktreeDir,
          queue: context.queue,
          queueJobId,
          timeoutMs,
          outputTailLimit,
          signal: context.signal,
        }
      )
      outputTail = installResult.outputTail
      if (installResult.exitCode !== 0) {
        installFailed = true
        outcome = {
          status: installResult.cancelled ? 'cancelled' : 'failed',
          exitCode: installResult.exitCode,
          busy: false,
          outputTail,
          error: truncateError(
            installResult.error ??
              `Dependency setup exited with code ${installResult.exitCode}`
          ),
        }
      }
    }
    if (!installFailed) {
      const runResult = await spawnManagedProcess(argv, {
        cwd: worktreeDir,
        queue: context.queue,
        queueJobId,
        timeoutMs,
        outputTailLimit,
        initialOutput: outputTail,
        signal: context.signal,
      })
      outcome = {
        status: runResult.cancelled
          ? 'cancelled'
          : runResult.exitCode === 0
            ? 'succeeded'
            : 'failed',
        exitCode: runResult.exitCode,
        busy: false,
        outputTail: runResult.outputTail,
        ...(runResult.error ? { error: truncateError(runResult.error) } : {}),
      }
    }
  } catch (error) {
    outcome = {
      status: 'failed',
      exitCode: 1,
      busy: false,
      outputTail: outcome.outputTail,
      error: truncateError(error),
    }
  } finally {
    if (queueJobId) {
      await context.queue.finish(queueJobId, !admitted).catch(() => undefined)
    }
    if (worktreeCreated) {
      await execGit(['worktree', 'remove', '--force', worktreeDir], checkoutPath).catch(
        () => undefined
      )
      await rm(worktreeDir, { recursive: true, force: true }).catch(() => undefined)
      await execGit(['worktree', 'prune'], checkoutPath).catch(() => undefined)
      worktreeRemoved = !existsSync(worktreeDir)
    }
  }

  return { ...outcome, worktreeRemoved }
}
