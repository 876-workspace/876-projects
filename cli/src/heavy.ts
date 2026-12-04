import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { constants, hostname } from 'node:os'
import type { Verification } from '@876/projects'
import {
  createDaemonClient,
  DAEMON_ENDPOINTS,
  daemonPaths,
  DEFAULT_SCRIPT_JOB_CLASS,
  isTerminalDaemonCommandStatus,
  MAX_REMOTE_HEAVY_MAX_WAIT_MS,
  submitHeavyJobSchema,
  type DaemonClient,
  type DaemonHttpApi,
  type HeavyCheckResult,
  type HeavyClass,
  type HeavyHolder,
  type HeavyJobDaemonCommand,
  type RemoteHeavyJobClass,
  type RemoteHeavyScript,
  type HeavyVerifyResult,
} from '@876/projects/agent-daemon'
import type { FleetStatus } from '@876/projects'
import { processStartTime, resolveAncestorEntry } from '@876/projects/agent-lineage'
import type { HostEnvironment } from './env.js'
import type { CliOutput } from './cli.js'
import type { HeavyVerificationApi } from './daemon/api.js'
import {
  computeVerificationFingerprint,
  type VerificationFingerprintResult,
} from './daemon/fingerprint.js'
import { MEMORY_PRESSURE_LIMIT, memoryReserveMb } from './daemon/memory-limits.js'
import type { OperationLease } from './daemon/operation-lock.js'
import { isHolderAlive } from './daemon/proc-stat.js'
import type { readLocalHeavyCheck } from './daemon/proc-scan.js'
import {
  HEAVY_KEY_PATTERN,
  parseRemoteHeavyCommand,
} from './daemon/remote-command.js'
import type { inspectLocalRepoCommit } from './daemon/remote-job.js'
import { formatElapsedAge, formatHostBusyBlock } from './guard/busy.js'
import type { commandHeavyStats } from './heavy-stats.js'

const CLASSES: HeavyClass[] = ['check', 'test', 'build', 'install', 'deploy', 'migrate']
const REMOTE_CLASSES: RemoteHeavyJobClass[] = ['check', 'test', 'build']
const MACHINE_TARGET_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:@/-]{0,159}$/
const COMMIT_ARG_PATTERN = /^[0-9a-f]{7,64}$/i
const WAIT_UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3600_000 }
const HOLDER_POLL_MS = 100
const REMOTE_POLL_MS = 1_000
const REMOTE_POLL_GRACE_MS = 35 * 60_000
const VERIFY_KINDS = [
  'typecheck',
  'lint',
  'unit-test',
  'integration-test',
  'build',
  'migration',
  'runtime',
  'ui',
  'security',
  'manual-review',
] as const
const VERIFY_LEVELS = ['worker', 'orchestrator', 'product'] as const
export type VerifyKind = (typeof VERIFY_KINDS)[number]
export type VerifyLevel = (typeof VERIFY_LEVELS)[number]
export const MAX_VERIFY_OUTPUT_BYTES = 65_536
const ANSI_ESCAPE_PATTERN = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07\x1B]*(?:\x07|\x1B\\))/g
const QUEUE_STATUS_TIMEOUT_MS = 10_000
const FLEET_READ_TIMEOUT_MS = 8_000
/** A queued `eight76 heavy` prints why it still waits at least this often. */
export const HEAVY_WAIT_REPORT_MS = 60_000
const QUEUE_STATUS_BACKOFF_MS = 500
const QUEUE_STATUS_BACKOFF_MAX_MS = 5_000
const TRANSPORT_CODES = new Set(['timeout', 'closed', 'socket', 'ECONNREFUSED', 'ECONNRESET', 'ENOENT', 'EPIPE', 'EAGAIN'])

/** A timed-out or dropped status call says nothing about the queued job; only a daemon answer is definite. */
function isTransientStatusError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code !== 'string' || TRANSPORT_CODES.has(code)
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/*
 * A queued job waits inside this process, so a static import here costs memory
 * for the whole wait. The API client, the queue, process control and the
 * machine config load only on the paths that use them, never while waiting.
 */
const loadMachine = () => import('./daemon/machine.js')
const loadOperationLock = () => import('./daemon/operation-lock.js')

async function readThisMachineId(homeDir: string): Promise<string> {
  return (await loadMachine()).machineId(homeDir)
}

async function resolveHttp(homeDir: string): Promise<DaemonHttpApi | null> {
  return (await loadOperationLock()).resolveLockHttp(homeDir)
}

export type VerifyOutputCapture = {
  outputDigest: string
  testCount: number | null
  failureCount: number | null
}

/** Rolling tail buffer retaining at most the final 64 KB of combined output bytes. */
export class TailByteBuffer {
  private buffer = Buffer.alloc(0)

  append(chunk: Buffer | string): void {
    const next = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
    if (next.length === 0) return
    if (next.length >= MAX_VERIFY_OUTPUT_BYTES) {
      this.buffer = Buffer.from(next.subarray(next.length - MAX_VERIFY_OUTPUT_BYTES))
      return
    }
    const combined = Buffer.concat([this.buffer, next])
    this.buffer =
      combined.length > MAX_VERIFY_OUTPUT_BYTES
        ? Buffer.from(combined.subarray(combined.length - MAX_VERIFY_OUTPUT_BYTES))
        : combined
  }

  toBuffer(): Buffer {
    return this.buffer
  }

  digestHex(): string {
    return createHash('sha256').update(this.buffer).digest('hex')
  }
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_PATTERN, '')
}

/** Parse Vitest `Tests ... (N)` summary counts from ANSI-stripped output. */
export function parseVitestCounts(rawText: string): {
  testCount: number | null
  failureCount: number | null
} {
  const clean = stripAnsi(rawText)
  const lineRegex = /^\s*Tests\s+([^\r\n]+?\(\d+\))\s*$/gm
  let lastLineBody: string | null = null
  for (const match of clean.matchAll(lineRegex)) {
    lastLineBody = match[1] ?? null
  }
  if (!lastLineBody) return { testCount: null, failureCount: null }

  const totalMatch = /\((\d+)\)\s*$/.exec(lastLineBody)
  if (!totalMatch) return { testCount: null, failureCount: null }
  const testCount = Number(totalMatch[1])
  const failedMatch = /\b(\d+)\s+failed\b/.exec(lastLineBody)
  const failureCount = failedMatch ? Number(failedMatch[1]) : 0
  return {
    testCount: Number.isFinite(testCount) ? testCount : null,
    failureCount: Number.isFinite(failureCount) ? failureCount : null,
  }
}

export function parseHeavyMemoryMb(raw: string): number | null {
  const match = /^(\d+(?:\.\d+)?)(m|mb|g|gb)?$/i.exec(raw.trim())
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) return null
  const unit = (match[2] ?? 'm').toLowerCase()
  const mb = Math.ceil(unit.startsWith('g') ? amount * 1024 : amount)
  return mb > 0 && mb <= 1_048_576 ? mb : null
}

export type ParsedHeavyArgs =
  | {
      mode: 'run'
      jobClass: HeavyClass
      key: string
      maxWaitMs: number
      memoryMb?: number
      lock?: string
      verify?: {
        name: string
        kind: VerifyKind
        level: VerifyLevel
      }
      command: string[]
    }
  | {
      mode: 'remote'
      machine: string
      commit?: string
      jobClass: RemoteHeavyJobClass
      script: RemoteHeavyScript
      workspaceFilter?: string
      targets: string[]
      key: string
      maxWaitMs: number
    }
  | {
      mode: 'check'
      json: boolean
      jobClass?: HeavyClass
      key?: string
      memoryMb?: number
    }
  | {
      mode: 'stats'
      args: string[]
    }
  | {
      mode: 'queue'
      json: boolean
    }

function parseCheckArgs(args: string[]): Extract<ParsedHeavyArgs, { mode: 'check' }> {
  if (args.includes('--')) throw new Error('heavy --check does not accept a command')
  let json = false
  let jobClass: HeavyClass | undefined
  let key: string | undefined
  let memoryMb: number | undefined
  let seenCheck = false
  for (let index = 0; index < args.length; index++) {
    const flag = args[index]!
    if (flag === '--check') {
      if (seenCheck) throw new Error('Duplicate --check option')
      seenCheck = true
      continue
    }
    if (flag === '--json') {
      json = true
      continue
    }
    if (
      flag === '--class' ||
      flag === '--key' ||
      flag === '--memory' ||
      flag === '--memory-mb'
    ) {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`Invalid heavy option: ${flag}`)
      if (flag === '--class') {
        if (jobClass !== undefined) throw new Error('Duplicate --class option')
        if (!CLASSES.includes(value as HeavyClass))
          throw new Error('heavy --class must be check, test, build, install, deploy or migrate')
        jobClass = value as HeavyClass
      } else if (flag === '--key') {
        if (key !== undefined) throw new Error('Duplicate --key option')
        if (!HEAVY_KEY_PATTERN.test(value)) throw new Error('Invalid heavy key')
        key = value
      } else {
        if (memoryMb !== undefined) throw new Error(`Duplicate ${flag} option`)
        const parsedMb = parseHeavyMemoryMb(value)
        if (parsedMb === null)
          throw new Error('Invalid --memory: pass MB or GB (e.g. 4096, 4096m, 4g)')
        memoryMb = parsedMb
      }
      index += 1
      continue
    }
    throw new Error(`Invalid heavy option: ${flag}`)
  }
  return {
    mode: 'check',
    json,
    ...(jobClass ? { jobClass } : {}),
    ...(key ? { key } : {}),
    ...(memoryMb !== undefined ? { memoryMb } : {}),
  }
}

function inferVerifyJobClass(command: readonly string[]): HeavyClass {
  const runsTestRunner = command.some((token) =>
    /(?:^|[\\/])(vitest|jest|pytest)(?:\.[mc]?[jt]s)?$/i.test(token) ||
    /\b(?:vitest|jest|pytest)\b/i.test(token)
  )
  return runsTestRunner ? 'test' : 'check'
}

function inferVerifyKind(
  command: readonly string[],
  verifyName: string,
  jobClass: HeavyClass
): VerifyKind {
  const corpus = `${command.join(' ')} ${verifyName}`.toLowerCase()
  if (/\b(?:integration[- ]?test|e2e)\b/.test(corpus)) return 'integration-test'
  if (/\b(?:vitest|jest|pytest|unit[- ]?test)\b/.test(corpus) || jobClass === 'test') {
    return 'unit-test'
  }
  if (/\b(?:tsc|typecheck|type-check|svelte-check|pyright|mypy)\b/.test(corpus)) {
    return 'typecheck'
  }
  if (/\b(?:eslint|oxlint|biome|lint|prettier)\b/.test(corpus)) return 'lint'
  if (/\bbuild\b/.test(corpus)) return 'build'
  if (/\bmigrat/.test(corpus)) return 'migration'
  return 'runtime'
}

export function parseHeavyArgs(args: string[]): ParsedHeavyArgs {
  if (args[0] === 'stats') return { mode: 'stats', args: args.slice(1) }
  if (args[0] === 'queue') {
    const rest = args.slice(1)
    if (rest.some((arg) => arg !== '--json'))
      throw new Error('Usage: eight76 heavy queue [--json]')
    return { mode: 'queue', json: rest.includes('--json') }
  }
  if (args.includes('--check')) return parseCheckArgs(args)
  const separator = args.indexOf('--')
  if (separator < 0 || separator === args.length - 1) throw new Error('heavy requires -- command…')
  const values = new Map<string, string>()
  const allowedFlags = [
    '--class',
    '--key',
    '--max-wait',
    '--memory',
    '--memory-mb',
    '--lock',
    '--on',
    '--commit',
    '--verify',
    '--kind',
    '--level',
  ]
  for (let index = 0; index < separator; index += 2) {
    const flag = args[index]!
    const value = args[index + 1]
    if (!allowedFlags.includes(flag) || !value || value.startsWith('--') || values.has(flag))
      throw new Error(`Invalid heavy option: ${flag}`)
    values.set(flag, value)
  }
  const command = args.slice(separator + 1)
  const verifyName = values.get('--verify')
  const rawKind = values.get('--kind')
  const rawLevel = values.get('--level')
  if ((rawKind !== undefined || rawLevel !== undefined) && !verifyName) {
    throw new Error('--kind and --level require --verify <name>')
  }
  if (verifyName !== undefined && (!verifyName.trim() || verifyName.length > 200)) {
    throw new Error('Invalid --verify name')
  }
  if (rawKind !== undefined && !(VERIFY_KINDS as readonly string[]).includes(rawKind)) {
    throw new Error(`Invalid --kind: ${rawKind}`)
  }
  if (rawLevel !== undefined && !(VERIFY_LEVELS as readonly string[]).includes(rawLevel)) {
    throw new Error(`Invalid --level: ${rawLevel}`)
  }

  const rawMemory = values.get('--memory')
  const rawMemoryMb = values.get('--memory-mb')
  if (rawMemory !== undefined && rawMemoryMb !== undefined) {
    throw new Error('Use --memory or --memory-mb, not both')
  }
  const declaredMemoryRaw = rawMemory ?? rawMemoryMb
  const memoryMb =
    declaredMemoryRaw !== undefined
      ? parseHeavyMemoryMb(declaredMemoryRaw)
      : undefined
  if (declaredMemoryRaw !== undefined && memoryMb === null) {
    throw new Error('Invalid --memory: pass MB or GB (e.g. 4096, 4096m, 4g)')
  }

  const duration = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(values.get('--max-wait') ?? '20m')
  const maxWaitMs = duration ? Number(duration[1]) * (WAIT_UNITS[duration[2]!] ?? 0) : 0
  const targetMachine = values.get('--on')
  const commit = values.get('--commit')

  if (targetMachine !== undefined) {
    if (!MACHINE_TARGET_PATTERN.test(targetMachine) || targetMachine.includes('..')) {
      throw new Error('Invalid --on machine target')
    }
    if (memoryMb !== undefined) {
      throw new Error('heavy --on cannot be combined with --memory')
    }
    if (values.has('--lock')) {
      throw new Error('heavy --on cannot be combined with --lock')
    }
    if (verifyName !== undefined) {
      throw new Error('heavy --on cannot be combined with --verify')
    }
    const requestedClass = values.get('--class') as HeavyClass | undefined
    if (requestedClass !== undefined && !REMOTE_CLASSES.includes(requestedClass as RemoteHeavyJobClass)) {
      throw new Error('heavy --on only supports check, test, or build classes')
    }
    if (commit !== undefined && !COMMIT_ARG_PATTERN.test(commit)) {
      throw new Error('Invalid --commit SHA: expected 7-64 hex characters')
    }
    if (!Number.isFinite(maxWaitMs) || maxWaitMs < 1_000 || maxWaitMs > MAX_REMOTE_HEAVY_MAX_WAIT_MS) {
      throw new Error('Invalid --max-wait for remote job (between 1s and 1h)')
    }
    const spec = parseRemoteHeavyCommand(command)
    const jobClass = (requestedClass as RemoteHeavyJobClass | undefined) ?? DEFAULT_SCRIPT_JOB_CLASS[spec.script]
    const key = values.get('--key') ?? `${basename(process.cwd())}:${jobClass}`
    if (!HEAVY_KEY_PATTERN.test(key) || key.includes('..')) throw new Error('Invalid heavy key')
    return {
      mode: 'remote',
      machine: targetMachine,
      ...(commit ? { commit } : {}),
      jobClass,
      script: spec.script,
      ...(spec.workspaceFilter ? { workspaceFilter: spec.workspaceFilter } : {}),
      targets: spec.targets,
      key,
      maxWaitMs: Math.trunc(maxWaitMs),
    }
  }

  if (commit !== undefined) throw new Error('heavy --commit requires --on <machine>')
  const explicitClass = values.get('--class') as HeavyClass | undefined
  if (explicitClass !== undefined && !CLASSES.includes(explicitClass)) {
    throw new Error('heavy --class must be check, test, build, install, deploy or migrate')
  }
  if (explicitClass === undefined && !verifyName) {
    throw new Error('heavy --class must be check, test, build, install, deploy or migrate')
  }
  const jobClass = explicitClass ?? inferVerifyJobClass(command)
  if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0 || maxWaitMs > 86400000) throw new Error('Invalid --max-wait (maximum 24h)')
  const key = values.get('--key') ?? `${basename(process.cwd())}:${jobClass}`
  if (!HEAVY_KEY_PATTERN.test(key)) throw new Error('Invalid heavy key')
  const lock = values.get('--lock')
  if (lock !== undefined && (!lock.trim() || lock.length > 200)) throw new Error('Invalid lock scope')
  if ((jobClass === 'deploy' || jobClass === 'migrate') && !lock) throw new Error('deploy and migrate require --lock <scope>')

  const verify = verifyName
    ? {
        name: verifyName.trim(),
        kind: (rawKind as VerifyKind | undefined) ?? inferVerifyKind(command, verifyName, jobClass),
        level: (rawLevel as VerifyLevel | undefined) ?? 'worker',
      }
    : undefined

  return {
    mode: 'run',
    jobClass,
    key,
    maxWaitMs,
    ...(typeof memoryMb === 'number' ? { memoryMb } : {}),
    ...(lock !== undefined ? { lock } : {}),
    ...(verify ? { verify } : {}),
    command,
  }
}

/** Execute with inherited terminal streams (or live-forwarded tail capture for --verify), argument boundaries and exit status. */
export async function runHeavyCommand(command: string[], options: {
  lease?: OperationLease
  verify?: () => Promise<boolean>
  out: CliOutput
  captureOutput?: boolean
  stdoutStream?: Pick<NodeJS.WriteStream, 'write'>
  stderrStream?: Pick<NodeJS.WriteStream, 'write'>
  onOutputCapture?: (capture: VerifyOutputCapture) => void
}) {
  const { managedCommand, terminateGroup, settleManagedGroup } = await import('./daemon/processes.js')
  const [file, ...args] = managedCommand(command)
  const capturing = Boolean(options.captureOutput)
  const child = spawn(file!, args, {
    stdio: capturing ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      EIGHT76_HEAVY_ACTIVE: '1',
      ...(options.lease ? { PROJECTS_OPERATION_FENCING_TOKEN: options.lease.fencingToken } : {}),
    },
  })
  const tailBuffer = capturing ? new TailByteBuffer() : null
  if (capturing && tailBuffer) {
    const stdoutTarget = options.stdoutStream ?? process.stdout
    const stderrTarget = options.stderrStream ?? process.stderr
    child.stdout?.on('data', (chunk: Buffer) => {
      tailBuffer.append(chunk)
      stdoutTarget.write(chunk)
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      tailBuffer.append(chunk)
      stderrTarget.write(chunk)
    })
  }
  let lost = false
  let checking = false
  let finished = false
  let interrupted: number | undefined
  let cancelTermination: (() => void) | undefined
  const stop = () => { if (child.pid && !cancelTermination) cancelTermination = terminateGroup(child.pid) }
  const onLost = () => { if (lost || finished) return; lost = true; options.out.log('Operation lease or daemon connection lost; stopping command.'); stop() }
  const interrupt = () => { interrupted = 130; stop() }
  const terminate = () => { interrupted = 143; stop() }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', terminate)
  options.lease?.start(onLost)
  let consecutiveVerifyFailures = 0
  const noteVerifyResult = (ok: boolean) => {
    consecutiveVerifyFailures = ok ? 0 : consecutiveVerifyFailures + 1
    if (consecutiveVerifyFailures >= 3) onLost()
  }
  const timer = options.verify ? setInterval(() => {
    if (checking) return
    checking = true
    void options.verify!().then(noteVerifyResult, () => noteVerifyResult(false)).finally(() => { checking = false })
  }, 1000) : undefined
  let exitCode = 1
  try {
    exitCode = await new Promise<number>((resolve) => {
      child.once('error', (error) => { options.out.log(`Could not start heavy command: ${error.message}`); resolve(127) })
      child.once(capturing ? 'close' : 'exit', (code, signal) => {
        const signalNumber = signal ? constants.signals[signal] : undefined
        resolve(code ?? (signalNumber ? 128 + signalNumber : 1))
      })
    })
  } finally {
    clearInterval(timer)
    cancelTermination?.()
    if (child.pid) await settleManagedGroup(child.pid)
    finished = true
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', terminate)
    if (capturing && tailBuffer) {
      const counts = parseVitestCounts(tailBuffer.toBuffer().toString('utf8'))
      options.onOutputCapture?.({
        outputDigest: tailBuffer.digestHex(),
        testCount: counts.testCount,
        failureCount: counts.failureCount,
      })
    }
  }
  return lost ? 75 : interrupted ?? exitCode
}

export function formatHeavyCheck(result: HeavyCheckResult, now = Date.now()): string {
  const activeCount = result.admitted.length + result.observed.length
  const headroomMb = Math.max(0, Math.floor(result.memAvailableMb - result.reserveMb))
  const lines = [
    result.busy
      ? `busy (${result.machine}): ${result.busyReason ?? 'host capacity limit'}`
      : `free (${result.machine}): ${Math.max(0, result.concurrencyCap - activeCount)} slot(s) available`,
    `capacity: ${activeCount}/${result.concurrencyCap} heavy, ${headroomMb} MB headroom (${Math.round(result.memAvailableMb)} MB available, ${result.reserveMb} MB reserve), PSI ${result.memoryPressure}%`,
  ]
  for (const holder of result.holders) {
    const gb = (Math.max(0, holder.rssMb) / 1024).toFixed(1)
    const age = formatElapsedAge(Math.max(0, now - holder.startedAt))
    const pidPart = holder.pid > 0 ? `pid ${holder.pid}` : 'pid unknown'
    lines.push(
      `holder: ${holder.key} (${holder.provenance}, ${pidPart}, ${gb} GB, ${age}, ${holder.who})`
    )
  }
  for (const waiter of result.queued) {
    const age = formatElapsedAge(waiter.waitedMs)
    lines.push(
      `queued #${waiter.position}: ${waiter.key} (${waiter.jobClass}, ${age}, ${waiter.who}${waiter.behindKey ? `, behind ${waiter.behindKey}` : ''})`
    )
  }
  if (result.retryAfterSec !== undefined) {
    lines.push(`retry-after: ${result.retryAfterSec}s`)
  }
  return lines.join('\n')
}

/** Every queued heavy job on this machine, in admission order, with why it waits. */
/** The folder name of a repository's root, which keys its measured costs. */
export function repositoryName(root: string): string {
  return basename(root.replace(/\/+$/, '')) || root
}

async function gitToplevel(cwd: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['rev-parse', '--show-toplevel'],
      { cwd, timeout: 3000 },
      (error, stdout) => resolve(error ? null : stdout.trim() || null)
    )
  })
}

export function formatHeavyQueue(
  result: HeavyCheckResult,
  elsewhere: ReadonlyMap<string, string> = new Map()
): string {
  const activeCount = result.admitted.length + result.observed.length
  const lines = [
    `${result.machine}: ${activeCount} heavy running, ${result.queued.length} queued, ${Math.round(result.memAvailableMb)} MB available`,
  ]
  for (const holder of result.holders)
    lines.push(`running: ${holder.key} (${holder.provenance}, ${holder.who})`)
  if (result.queued.length === 0) lines.push('queue is empty')
  for (const waiter of result.queued)
    lines.push(
      `#${waiter.position} ${waiter.key} (${waiter.jobClass}, ${waiter.who}, waited ${formatElapsedAge(waiter.waitedMs)}): ${waiter.reason ?? 'waiting'}${elsewhere.has(waiter.id) ? `; ${elsewhere.get(waiter.id)}` : ''}`
    )
  return lines.join('\n')
}

export type HeavyDependencies = {
  client?: DaemonClient
  run?: typeof runHeavyCommand
  stderr?: (line: string) => void
  stdoutStream?: Pick<NodeJS.WriteStream, 'write'>
  stderrStream?: Pick<NodeJS.WriteStream, 'write'>
  localCheck?: typeof readLocalHeavyCheck
  stats?: typeof commandHeavyStats
  holderAlive?: (pid: number, startTime: string) => Promise<boolean>
  http?: DaemonHttpApi
  cwd?: string
  inspectRepo?: typeof inspectLocalRepoCommit
  pollIntervalMs?: number
  /** How often a queued job repeats its wait reason; defaults to HEAVY_WAIT_REPORT_MS. */
  waitReportMs?: number
  computeFingerprint?: typeof computeVerificationFingerprint
  verificationApi?: HeavyVerificationApi
  machineId?: (homeDir: string) => Promise<string>
}

type VerifyTarget = {
  api: HeavyVerificationApi
  runId: string
  machineId: string | null
  executionId: string
}

function buildVerifySummary(exitCode: number, capture?: VerifyOutputCapture): string {
  if (capture?.testCount !== null && capture?.testCount !== undefined) {
    const failed = capture.failureCount ?? 0
    return failed > 0 ? `${failed} of ${capture.testCount} failed` : `${capture.testCount} passed`
  }
  return exitCode === 0 ? 'passed' : `exited with code ${exitCode}`
}

async function resolveVerifyTarget(
  env: HostEnvironment,
  verifyExecId: string | undefined,
  dependencies: HeavyDependencies
): Promise<VerifyTarget | null> {
  if (!verifyExecId) return null
  try {
    const api =
      dependencies.verificationApi ??
      (await (await import('./daemon/api.js')).resolveVerificationApi(env.homeDir))
    if (!api) return null
    const [runId, resolvedMachineId] = await Promise.all([
      api.resolveRunId(verifyExecId),
      (dependencies.machineId ?? readThisMachineId)(env.homeDir).catch(() => null),
    ])
    if (!runId) return null
    return { api, runId, machineId: resolvedMachineId, executionId: verifyExecId }
  } catch {
    return null
  }
}

function toUnixSeconds(ms: number): number {
  return Math.floor(ms / 1000)
}

async function createCouldNotRunVerification(params: {
  verify: NonNullable<Extract<ParsedHeavyArgs, { mode: 'run' }>['verify']>
  command: string[]
  verifyTarget: VerifyTarget | null
  fpResult?: VerificationFingerprintResult
  startedAtMs: number
  reason: string
}): Promise<{ verificationId?: string; verifyResult: HeavyVerifyResult }> {
  const finishedAtMs = Date.now()
  const durationMs = Math.max(0, finishedAtMs - params.startedAtMs)
  const startedAt = toUnixSeconds(params.startedAtMs)
  const finishedAt = toUnixSeconds(finishedAtMs)
  const summary = `Could not run (${params.reason})`
  let verificationId: string | undefined
  if (params.verifyTarget) {
    const created = await params.verifyTarget.api
      .createVerification(params.verifyTarget.runId, {
        name: params.verify.name,
        kind: params.verify.kind,
        level: params.verify.level,
        command: params.command.join(' '),
        executionId: params.verifyTarget.executionId,
        status: 'could-not-run',
        summary,
        fingerprint: params.fpResult?.fingerprint ?? null,
        machineId: params.verifyTarget.machineId,
        exitCode: 75,
        startedAt,
        finishedAt,
        durationMs,
        toolchain: params.fpResult?.toolchain ?? null,
      })
      .catch(() => null)
    verificationId = created?.id ?? undefined
  }
  return {
    verificationId,
    verifyResult: {
      exitCode: 75,
      durationMs,
      testCount: null,
      failureCount: null,
      outputDigest: null,
      verificationId: verificationId ?? null,
      status: 'could-not-run',
      summary,
      startedAt,
      finishedAt,
    },
  }
}

async function executeCheckedCommand(params: {
  run: typeof runHeavyCommand
  parsed: Extract<ParsedHeavyArgs, { mode: 'run' }>
  out: CliOutput
  lease?: OperationLease
  verifyAdmission?: () => Promise<boolean>
  dependencies: HeavyDependencies
  fpResult?: VerificationFingerprintResult
  verifyTarget: VerifyTarget | null
  onStarted?: (verificationId: string | undefined) => Promise<boolean>
}): Promise<{ exitCode: number; verifyResult?: HeavyVerifyResult; abortedBeforeRun?: boolean }> {
  if (!params.parsed.verify) {
    if (params.onStarted && !(await params.onStarted(undefined))) {
      return { exitCode: 75, abortedBeforeRun: true }
    }
    const exitCode = await params.run(params.parsed.command, {
      out: params.out,
      lease: params.lease,
      verify: params.verifyAdmission,
    })
    return { exitCode }
  }

  const startedAtMs = Date.now()
  const startedAt = toUnixSeconds(startedAtMs)
  let verificationId: string | undefined
  if (params.verifyTarget) {
    const created = await params.verifyTarget.api
      .createVerification(params.verifyTarget.runId, {
        name: params.parsed.verify.name,
        kind: params.parsed.verify.kind,
        level: params.parsed.verify.level,
        command: params.parsed.command.join(' '),
        executionId: params.verifyTarget.executionId,
        status: 'running',
        fingerprint: params.fpResult?.fingerprint ?? null,
        machineId: params.verifyTarget.machineId,
        startedAt,
        toolchain: params.fpResult?.toolchain ?? null,
      })
      .catch(() => null)
    verificationId = created?.id ?? undefined
  }

  if (params.onStarted && !(await params.onStarted(verificationId))) {
    const finishedAtMs = Date.now()
    const finishedAt = toUnixSeconds(finishedAtMs)
    const durationMs = Math.max(0, finishedAtMs - startedAtMs)
    const summary = 'Could not run (host busy: admission was withdrawn)'
    if (params.verifyTarget && verificationId) {
      await params.verifyTarget.api
        .updateVerification(verificationId, {
          status: 'could-not-run',
          exitCode: 75,
          finishedAt,
          durationMs,
          summary,
        })
        .catch(() => false)
    }
    return {
      exitCode: 75,
      abortedBeforeRun: true,
      verifyResult: {
        exitCode: 75,
        durationMs,
        testCount: null,
        failureCount: null,
        outputDigest: null,
        verificationId: verificationId ?? null,
        status: 'could-not-run',
        summary,
        startedAt,
        finishedAt,
      },
    }
  }

  let capture: VerifyOutputCapture | undefined
  const exitCode = await params.run(params.parsed.command, {
    out: params.out,
    lease: params.lease,
    verify: params.verifyAdmission,
    captureOutput: true,
    stdoutStream: params.dependencies.stdoutStream,
    stderrStream: params.dependencies.stderrStream,
    onOutputCapture: (cap) => {
      capture = cap
    },
  })

  const finishedAtMs = Date.now()
  const finishedAt = toUnixSeconds(finishedAtMs)
  const durationMs = Math.max(0, finishedAtMs - startedAtMs)
  const status: 'passed' | 'failed' = exitCode === 0 ? 'passed' : 'failed'
  const summary = buildVerifySummary(exitCode, capture)
  const verifyResult: HeavyVerifyResult = {
    exitCode,
    durationMs,
    testCount: capture?.testCount ?? null,
    failureCount: capture?.failureCount ?? null,
    outputDigest: capture?.outputDigest ?? null,
    verificationId: verificationId ?? null,
    status,
    summary,
    startedAt,
    finishedAt,
  }

  if (params.verifyTarget && verificationId) {
    await params.verifyTarget.api
      .updateVerification(verificationId, {
        status,
        exitCode,
        durationMs,
        startedAt,
        finishedAt,
        verifiedAt: finishedAt,
        testCount: verifyResult.testCount,
        failureCount: verifyResult.failureCount,
        outputDigest: verifyResult.outputDigest,
        summary,
      })
      .catch(() => false)
  }

  return { exitCode, verifyResult }
}

async function commandHeavyCheck(
  env: HostEnvironment,
  out: CliOutput,
  parsed: Extract<ParsedHeavyArgs, { mode: 'check' }>,
  dependencies: HeavyDependencies
): Promise<number> {
  const client =
    dependencies.client ??
    createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  let result: HeavyCheckResult
  try {
    if (process.env.PROJECTS_DAEMON === 'off' && !dependencies.client) {
      throw new Error('disabled')
    }
    await client.call('ping', {})
    result = await client.call('heavy.check', {
      ...(parsed.jobClass ? { jobClass: parsed.jobClass } : {}),
      ...(parsed.key ? { key: parsed.key } : {}),
      ...(parsed.memoryMb !== undefined ? { costMb: parsed.memoryMb } : {}),
    })
  } catch {
    const localCheck = dependencies.localCheck ?? (await import('./daemon/proc-scan.js')).readLocalHeavyCheck
    result = await localCheck({
      homeDir: env.homeDir,
      ...(parsed.jobClass ? { jobClass: parsed.jobClass } : {}),
      ...(parsed.key ? { key: parsed.key } : {}),
      ...(parsed.memoryMb !== undefined ? { costMb: parsed.memoryMb } : {}),
    })
  }
  out.log(parsed.json ? JSON.stringify(result, null, 2) : formatHeavyCheck(result))
  return result.busy ? 75 : 0
}

/** Which other machines could start a queued job now, or null for classes that cannot run remotely. */
function describeOtherMachines(
  fleet: FleetStatus,
  job: { jobClass: HeavyClass; costMb: number },
  own: { id: string | null; label: string }
): string | null {
  if (!REMOTE_CLASSES.includes(job.jobClass as RemoteHeavyJobClass)) return null
  const free = fleet.machines.flatMap((machine) => {
    const snapshot = machine.snapshot
    if (machine.id === own.id || machine.label === own.label) return []
    if (!machine.online || machine.draining || !snapshot?.heavy) return []
    if (snapshot.heavy.entries.length > 0 || snapshot.heavy.waiters.length > 0) return []
    if ((snapshot.memoryPressure ?? 0) >= MEMORY_PRESSURE_LIMIT) return []
    const spareMb =
      snapshot.availableMemoryBytes / 1024 ** 2 -
      memoryReserveMb(snapshot.totalMemoryBytes / 1024 ** 2)
    return spareMb >= job.costMb ? [{ label: machine.label, spareMb }] : []
  })
  if (free.length === 0) return 'no other machine can take it now'
  return `could run now on ${free.sort((a, b) => b.spareMb - a.spareMb).map((m) => m.label).join(', ')}`
}

/** Notes by queued job id; empty without credentials or a reachable fleet. */
async function otherMachineNotes(
  env: HostEnvironment,
  result: HeavyCheckResult,
  dependencies: HeavyDependencies
): Promise<Map<string, string>> {
  const notes = new Map<string, string>()
  if (!result.queued.some((job) => REMOTE_CLASSES.includes(job.jobClass as RemoteHeavyJobClass)))
    return notes
  try {
    const http = dependencies.http ?? (await resolveHttp(env.homeDir))
    if (!http) return notes
    const fleet = await http.get<FleetStatus>('/delivery/fleet', AbortSignal.timeout(5_000))
    if (fleet.error || !fleet.data) return notes
    const id = await (dependencies.machineId ?? readThisMachineId)(env.homeDir).catch(() => null)
    for (const job of result.queued) {
      const note = describeOtherMachines(fleet.data, job, { id, label: result.machine })
      if (note) notes.set(job.id, note)
    }
  } catch {
    /* The suggestion is advice; the queue works without it. */
  }
  return notes
}

/**
 * The same notes for a job that is still waiting. The daemon reads the fleet,
 * so the waiting process never loads the API client.
 */
async function waitingNotes(
  env: HostEnvironment,
  client: DaemonClient,
  dependencies: HeavyDependencies
): Promise<Map<string, string>> {
  const check = await client.call('heavy.check', {})
  if (dependencies.http) return otherMachineNotes(env, check, dependencies)
  const { fleet, machineId } = await client.call('heavy.fleet', {}, FLEET_READ_TIMEOUT_MS)
  if (!fleet) return new Map()
  return otherMachineNotes(env, check, {
    ...dependencies,
    http: { get: async () => ({ data: fleet, error: null }) } as unknown as DaemonHttpApi,
    machineId: async () => machineId,
  })
}

async function commandHeavyQueue(
  env: HostEnvironment,
  out: CliOutput,
  parsed: Extract<ParsedHeavyArgs, { mode: 'queue' }>,
  dependencies: HeavyDependencies
): Promise<number> {
  const client =
    dependencies.client ??
    createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  let result: HeavyCheckResult
  try {
    if (process.env.PROJECTS_DAEMON === 'off' && !dependencies.client)
      throw new Error('disabled')
    await client.call('ping', {})
    result = await client.call('heavy.check', {})
  } catch {
    out.log('Daemon unavailable; the heavy queue lives in the daemon.')
    return 1
  }
  out.log(
    parsed.json
      ? JSON.stringify(result, null, 2)
      : formatHeavyQueue(result, await otherMachineNotes(env, result, dependencies))
  )
  return 0
}

async function waitForHeavyStep(
  stepMs: number,
  holder: HeavyHolder | undefined,
  holderAlive: (pid: number, startTime: string) => Promise<boolean>
) {
  if (!holder || holder.pid <= 0 || !holder.startTime || process.platform !== 'linux') {
    await sleep(stepMs)
    return
  }
  let remaining = stepMs
  while (remaining > 0) {
    const slice = Math.min(HOLDER_POLL_MS, remaining)
    await sleep(slice)
    remaining -= slice
    if (!(await holderAlive(holder.pid, holder.startTime).catch(() => true))) {
      return
    }
  }
}

async function resolveTargetMachine(
  http: DaemonHttpApi,
  target: string,
  out: CliOutput
): Promise<{ ok: true; machineId: string } | { ok: false; code: number }> {
  const fleet = await http.get<FleetStatus>(
    `/delivery/fleet?machine=${encodeURIComponent(target)}`,
    AbortSignal.timeout(15_000)
  )
  if (fleet.error || !fleet.data) {
    out.log(fleet.error?.message ?? 'Unable to query fleet machines.')
    return { ok: false, code: fleet.error?.code === 'network/offline' ? 75 : 1 }
  }
  const exactId = fleet.data.machines.find((machine) => machine.id === target)
  const labelMatches = exactId
    ? [exactId]
    : fleet.data.machines.filter((machine) => machine.label === target)
  if (labelMatches.length === 0) {
    out.log(`Unknown target machine: ${target}`)
    return { ok: false, code: 1 }
  }
  if (labelMatches.length > 1) {
    out.log(`Ambiguous machine label "${target}". Pass an exact machine ID.`)
    return { ok: false, code: 1 }
  }
  const machine = labelMatches[0]!
  if (!machine.online) {
    out.log(`Target machine ${machine.label} (${machine.id}) is offline.`)
    return { ok: false, code: 75 }
  }
  if (machine.draining) {
    out.log(`Target machine ${machine.label} (${machine.id}) is draining.`)
    return { ok: false, code: 75 }
  }
  return { ok: true, machineId: machine.id }
}

async function commandHeavyRemote(
  env: HostEnvironment,
  out: CliOutput,
  parsed: Extract<ParsedHeavyArgs, { mode: 'remote' }>,
  dependencies: HeavyDependencies
): Promise<number> {
  let repo: Awaited<ReturnType<typeof inspectLocalRepoCommit>>
  try {
    const inspect =
      dependencies.inspectRepo ?? (await import('./daemon/remote-job.js')).inspectLocalRepoCommit
    repo = await inspect(
      dependencies.cwd ?? process.cwd(),
      parsed.commit
    )
  } catch (error) {
    out.log(error instanceof Error ? error.message : String(error))
    return 1
  }

  const http = dependencies.http ?? (await resolveHttp(env.homeDir))
  if (!http) {
    out.log('Remote heavy jobs require Projects credentials.')
    return 1
  }

  const resolved = await resolveTargetMachine(http, parsed.machine, out)
  if (!resolved.ok) return resolved.code

  const executionId =
    process.env.PROJECTS_EXECUTION_ID ??
    (await resolveAncestorEntry(env.homeDir))?.executionId ??
    undefined

  let submitBody: ReturnType<typeof submitHeavyJobSchema.parse>
  try {
    submitBody = submitHeavyJobSchema.parse({
      kind: 'heavy_job',
      machine: resolved.machineId,
      repositoryUrl: repo.repositoryUrl,
      commitSha: repo.commitSha,
      script: parsed.script,
      jobClass: parsed.jobClass,
      ...(parsed.workspaceFilter ? { workspaceFilter: parsed.workspaceFilter } : {}),
      ...(parsed.targets.length > 0 ? { targets: parsed.targets } : {}),
      key: parsed.key,
      maxWaitMs: parsed.maxWaitMs,
      ...(executionId ? { requestedByExecutionId: executionId } : {}),
    })
  } catch (error) {
    out.log(error instanceof Error ? error.message : String(error))
    return 1
  }

  const submitted = await http.post<HeavyJobDaemonCommand>(
    DAEMON_ENDPOINTS.submitCommand(),
    submitBody,
    AbortSignal.timeout(15_000)
  )
  if (submitted.error || !submitted.data) {
    const code = submitted.error?.code ?? ''
    out.log(submitted.error?.message ?? 'Failed to submit remote heavy job.')
    return /busy|offline|draining/i.test(code) ? 75 : 1
  }

  let current = submitted.data
  out.log(
    `Submitted ${parsed.key} to ${current.machineLabel ?? current.machineId} (${current.id}) at ${repo.commitSha.slice(0, 12)}`
  )

  const pollIntervalMs = Math.max(10, dependencies.pollIntervalMs ?? REMOTE_POLL_MS)
  const deadline = Date.now() + parsed.maxWaitMs + REMOTE_POLL_GRACE_MS
  let lastStatus = current.status
  let pollErrors = 0
  let interrupted: number | undefined
  const onSigInt = () => { interrupted = 130 }
  const onSigTerm = () => { interrupted = 143 }
  process.on('SIGINT', onSigInt)
  process.on('SIGTERM', onSigTerm)

  try {
    while (!isTerminalDaemonCommandStatus(current.status)) {
      if (interrupted !== undefined) {
        out.log(`Stopped waiting for remote job ${current.id}.`)
        return interrupted
      }
      if (Date.now() >= deadline) {
        out.log(`Timed out waiting for remote job ${current.id}.`)
        return 75
      }
      await sleep(Math.min(pollIntervalMs, Math.max(1, deadline - Date.now())))
      if (interrupted !== undefined) {
        out.log(`Stopped waiting for remote job ${current.id}.`)
        return interrupted
      }
      const next = await http.get<HeavyJobDaemonCommand>(
        DAEMON_ENDPOINTS.command(current.id),
        AbortSignal.timeout(15_000)
      )
      if (next.error || !next.data) {
        pollErrors += 1
        const code = next.error?.code ?? ''
        const transient = /network\/|timeout|unavailable|rate/i.test(code)
        if (!transient || pollErrors >= 3) {
          out.log(next.error?.message ?? `Lost status for remote job ${current.id}.`)
          return transient ? 75 : 1
        }
        continue
      }
      pollErrors = 0
      current = next.data
      if (current.status !== lastStatus && !isTerminalDaemonCommandStatus(current.status)) {
        lastStatus = current.status
        out.log(`Remote job ${current.id}: ${current.status}`)
      }
    }
  } finally {
    process.off('SIGINT', onSigInt)
    process.off('SIGTERM', onSigTerm)
  }

  const tail = current.result?.outputTail?.trimEnd()
  if (tail) out.log(tail)

  if (current.status === 'busy' || current.result?.busy) {
    out.log(
      current.result?.error ??
        `Target machine ${current.machineLabel ?? current.machineId} is busy.`
    )
    return current.result?.exitCode ?? 75
  }
  if (current.status === 'expired') {
    out.log(
      current.result?.error ??
        `Remote job ${current.id} expired waiting for target machine.`
    )
    return 75
  }
  if (current.status === 'succeeded') {
    out.log(`Remote job ${current.id} succeeded (exit 0)`)
    return current.result?.exitCode ?? 0
  }
  if (current.result?.error) out.log(current.result.error)
  if (current.status === 'cancelled') {
    out.log(`Remote job ${current.id} cancelled`)
    return current.result?.exitCode ?? 130
  }
  const code = current.result?.exitCode ?? 1
  out.log(`Remote job ${current.id} failed (exit ${code})`)
  return code
}

export async function commandHeavy(env: HostEnvironment, out: CliOutput, args: string[], dependencies: HeavyDependencies = {}): Promise<number> {
  let parsed: ParsedHeavyArgs
  try { parsed = parseHeavyArgs(args) }
  catch (error) { out.log((error as Error).message); return 1 }
  if (parsed.mode === 'stats') {
    const stats = dependencies.stats ?? (await import('./heavy-stats.js')).commandHeavyStats
    return stats(env, out, parsed.args)
  }
  if (parsed.mode === 'check') {
    return commandHeavyCheck(env, out, parsed, dependencies)
  }
  if (parsed.mode === 'queue') {
    return commandHeavyQueue(env, out, parsed, dependencies)
  }
  if (parsed.mode === 'remote') {
    return commandHeavyRemote(env, out, parsed, dependencies)
  }
  const run = dependencies.run ?? runHeavyCommand
  const stderr = dependencies.stderr ?? console.error
  const holderAlive = dependencies.holderAlive ?? ((pid, startTime) => isHolderAlive(pid, startTime))
  const client = dependencies.client ?? createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  const exclusive = !!parsed.lock
  const cwd = dependencies.cwd ?? process.cwd()
  const verifyExecId = process.env.PROJECTS_EXECUTION_ID?.trim() || undefined

  let fpResult: VerificationFingerprintResult | undefined
  if (parsed.verify) {
    try {
      fpResult = await (dependencies.computeFingerprint ?? computeVerificationFingerprint)({
        command: parsed.command,
        cwd,
      })
    } catch (error) {
      out.log(`Warning: verification fingerprint unavailable (${error instanceof Error ? error.message : String(error)}); running without sharing.`)
    }
  }

  // Resolved once the wait is over: it loads the API client.
  const resolveTarget = async () =>
    parsed.verify ? resolveVerifyTarget(env, verifyExecId, dependencies) : null

  try {
    if (process.env.PROJECTS_DAEMON === 'off' && !dependencies.client) throw new Error('disabled')
    await client.call('ping', {})
  } catch {
    if (exclusive) { out.log('Daemon unavailable; exclusive work requires the daemon and an operation lock.'); return 75 }
    out.log('Warning: daemon unavailable; running heavy command directly.')
    const executed = await executeCheckedCommand({
      run,
      parsed,
      out,
      dependencies,
      fpResult,
      verifyTarget: await resolveTarget(),
    })
    return executed.exitCode
  }
  const ownerStartTime = await processStartTime(process.pid)
  if (!ownerStartTime) { out.log('Cannot identify the heavy client process.'); return 75 }
  const executionId = verifyExecId ?? (await resolveAncestorEntry(env.homeDir))?.executionId ?? undefined
  let id: string | undefined
  let admitted = false
  let settledShared = false
  let verifyResult: HeavyVerifyResult | undefined
  let lease: OperationLease | undefined
  const waitStartedAt = Date.now()

  const emitBusyBlock = async (status: {
    machine?: string
    holder?: HeavyHolder
    retryAfterSec?: number
    reason?: string
  }) => {
    const machine =
      status.machine ??
      (await loadMachine()
        .then(({ machineConfig }) => machineConfig(env.homeDir))
        .then((cfg) => cfg.label)
        .catch(() => hostname()))
    const holder = status.holder
      ? {
          command: status.holder.command || status.holder.key,
          pid: status.holder.pid > 0 ? status.holder.pid : null,
          rssMb: status.holder.rssMb,
          elapsedMs: Math.max(0, Date.now() - status.holder.startedAt),
          who: status.holder.who,
        }
      : null
    stderr(
      formatHostBusyBlock({
        machine,
        jobClass: parsed.jobClass,
        key: parsed.key,
        waitedMs: Math.max(0, Date.now() - waitStartedAt),
        retryAfterSec: status.retryAfterSec,
        holder,
        reason: status.reason,
      })
    )
  }

  let stillQueued = false
  // Not awaited: a slow fleet read must never delay admission.
  const reportOtherMachines = async () => {
    if (!REMOTE_CLASSES.includes(parsed.jobClass as RemoteHeavyJobClass)) return
    const note = (await waitingNotes(env, client, dependencies)).get(id!)
    if (note && stillQueued) out.log(`${parsed.key} ${note}`)
  }
  const noteOtherMachines = () => {
    stillQueued = true
    void reportOtherMachines().catch(() => undefined)
  }

  try {
    let status = await client.call('heavy.enqueue', {
      jobClass: parsed.jobClass,
      key: parsed.key,
      maxWaitMs: parsed.maxWaitMs,
      ...(parsed.memoryMb !== undefined ? { memoryMb: parsed.memoryMb } : {}),
      ownerPid: process.pid,
      ownerStartTime,
      executionId,
      provenance: 'queued',
      command: parsed.command.join(' '),
      ...(fpResult ? { fingerprint: fpResult.fingerprint } : {}),
      repository: repositoryName(fpResult?.repoRoot ?? (await gitToplevel(cwd)) ?? cwd),
      ...(parsed.verify
        ? {
            verify: {
              name: parsed.verify.name,
              kind: parsed.verify.kind,
              level: parsed.verify.level,
              cwd: fpResult?.relCwd ?? '.',
            },
          }
        : {}),
    }, 15_000)
    id = status.id
    if (status.state === 'queued') {
      if (status.shared) {
        out.log(
          `Sharing in-flight verification ${parsed.verify?.name ?? parsed.key}${status.verificationId ? ` (${status.verificationId})` : ''}`
        )
      } else {
        out.log(`Queued ${parsed.key}: ${status.reason}`)
        noteOtherMachines()
      }
    }
    const deadline = waitStartedAt + parsed.maxWaitMs
    let statusFailures = 0
    let lastStatusError: string | undefined
    const waitReportMs = dependencies.waitReportMs ?? HEAVY_WAIT_REPORT_MS
    let lastReportAt = Date.now()
    while (status.state === 'queued' && Date.now() < deadline) {
      const step = statusFailures
        ? Math.min(QUEUE_STATUS_BACKOFF_MS * 2 ** (statusFailures - 1), QUEUE_STATUS_BACKOFF_MAX_MS)
        : status.shared ? 200 : 1000
      await waitForHeavyStep(Math.min(step, Math.max(1, deadline - Date.now())), status.holder, holderAlive)
      try {
        status = await client.call('heavy.status', { id }, QUEUE_STATUS_TIMEOUT_MS)
        statusFailures = 0
        lastStatusError = undefined
        if (status.state === 'queued' && !status.shared) {
          const at = Date.now()
          if (at - lastReportAt >= waitReportMs) {
            lastReportAt = at
            out.log(
              `Still queued ${parsed.key} (${formatElapsedAge(Math.max(0, at - waitStartedAt))}, #${status.position ?? 1}): ${status.reason ?? 'waiting'}`
            )
            noteOtherMachines()
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (!isTransientStatusError(error)) {
          throw new Error(`the daemon refused the queue status check for ${parsed.key} (${message}); not run: ${parsed.command.join(' ')}`)
        }
        statusFailures++
        lastStatusError = message
      }
    }
    stillQueued = false
    if (lastStatusError && status.state === 'queued') {
      throw new Error(
        `--max-wait elapsed while ${parsed.key} was queued and the daemon status check kept failing (${lastStatusError}); not run: ${parsed.command.join(' ')}`
      )
    }

    if (
      status.shared &&
      (status.state === 'completed' || status.state === 'expired' || status.state === 'failed')
    ) {
      settledShared = true
      const verifId = status.verifyResult?.verificationId ?? status.verificationId
      if (status.state === 'completed') {
        const exitCode = status.verifyResult?.exitCode ?? 0
        if (status.reason === 'reused') {
          out.log(
            `Reused verification ${parsed.verify?.name ?? parsed.key}${verifId ? ` (${verifId})` : ''}: passed on this commit, working tree, command and toolchain; not run again`
          )
          return exitCode
        }
        out.log(
          `Shared verification ${parsed.verify?.name ?? parsed.key}${verifId ? ` (${verifId})` : ''}: ${status.verifyResult?.status ?? 'completed'} (exit ${exitCode})`
        )
        return exitCode
      }
      if (status.state === 'expired') {
        if (verifId) {
          out.log(
            `Shared verification ${parsed.verify?.name ?? parsed.key} (${verifId}): could not run`
          )
        }
        await emitBusyBlock(status)
        return status.verifyResult?.exitCode ?? 75
      }
      const exitCode = status.verifyResult?.exitCode ?? 75
      out.log(
        `Shared verification ${parsed.verify?.name ?? parsed.key}${verifId ? ` (${verifId})` : ''}: ${status.reason ?? 'failed'}`
      )
      return exitCode
    }

    if (status.state !== 'admitted') {
      await emitBusyBlock(status)
      if (parsed.verify && !status.shared) {
        const busyReason = status.reason ?? 'host busy'
        const detail = status.holder
          ? `${busyReason}; held by ${status.holder.command || status.holder.key}`
          : busyReason
        const recorded = await createCouldNotRunVerification({
          verify: parsed.verify,
          command: parsed.command,
          verifyTarget: await resolveTarget(),
          fpResult,
          startedAtMs: waitStartedAt,
          reason: detail,
        })
        verifyResult = recorded.verifyResult
      }
      return 75
    }
    admitted = true
    out.log(`Admitted ${parsed.key}`)
    if (parsed.lock) {
      if (!executionId) { out.log('An operation lock requires a current Execution.'); return 75 }
      const http = await resolveHttp(env.homeDir)
      if (!http) { out.log('Operation lock unavailable: no Projects credentials.'); return 75 }
      const acquired = await (await loadOperationLock()).OperationLease.acquire(http, { scope: parsed.lock, holderExecutionId: executionId,
        machineId: await readThisMachineId(env.homeDir), ttlSeconds: 90 })
      if (acquired.error) { out.log(`Operation lock refused: ${acquired.error.code}`); return 75 }
      lease = acquired.data!
    }
    const verifyTarget = await resolveTarget()
    // The owner is the command wrapper; descendants inherit its OOM score.
    const executed = await executeCheckedCommand({
      run,
      parsed,
      out,
      lease,
      verifyAdmission: async () => (await client.call('heavy.status', { id: id! }, 10_000)).state === 'admitted',
      dependencies,
      fpResult,
      verifyTarget,
      onStarted: async (verificationId) => {
        const started = await client.call('heavy.started', {
          id: id!,
          pid: process.pid,
          startTime: ownerStartTime,
          ...(verificationId ? { verificationId } : {}),
        })
        if (!started.accepted) {
          out.log('host busy: admission was withdrawn')
          return false
        }
        return true
      },
    })
    verifyResult = executed.verifyResult
    if (executed.abortedBeforeRun) admitted = false
    return executed.exitCode
  } catch (error) {
    out.log(`Heavy work stopped: ${error instanceof Error ? error.message : String(error)}`)
    return 75
  } finally {
    if (lease) {
      const released = await lease.release().then((result) => !result.error, () => false)
      if (!released) out.log('Operation lock release failed; it will expire.')
    }
    if (id && !settledShared) {
      await client
        .call(
          'heavy.finish',
          admitted
            ? { id, ...(verifyResult ? { verifyResult } : {}) }
            : { id, expired: true, ...(verifyResult ? { verifyResult } : {}) }
        )
        .catch(() => undefined)
    }
  }
}
