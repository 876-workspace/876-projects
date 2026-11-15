import { spawn } from 'node:child_process'
import { constants, homedir } from 'node:os'
import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
  type HeavyCheckResult,
  type HeavyHolder,
  type HeavyRequest,
  type HeavyStatus,
} from '@876/projects/agent-daemon'
import { processStartTime, resolveAncestorEntry } from '@876/projects/agent-lineage'
import { isHolderAlive, readLocalHeavyCheck } from '../daemon/proc-scan.js'
import { WORKER_OOM_SCORE_ADJ } from '../daemon/processes.js'
import { formatHostBusyBlock, type HostBusyHolder } from './busy.js'
import {
  GuardToolNotFoundError,
  parseGuardWaitMs,
  resolveMachineName,
  resolveRealTool,
} from './resolve.js'
import { loadSignatures, matchCommandArgv, matchToolArgs } from './signatures.js'

const DEFAULT_STATUS_INTERVAL_MS = 15_000
const DEFAULT_POLL_INTERVAL_MS = 1_000
const DEFAULT_HOLDER_WATCH_MS = 250
const DEFAULT_PING_TIMEOUT_MS = 2_000
const MAX_COMMAND_CHARS = 2_000

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

export type SpawnToolFn = (
  command: string,
  args: readonly string[],
  env: Record<string, string>,
  options?: { heavy?: boolean },
) => Promise<number>

export type GuardDependencies = {
  env?: Record<string, string | undefined>
  cwd?: string
  homeDir?: string
  selfPath?: string
  guardDirs?: readonly string[]
  client?: DaemonClient
  proc?: string
  procSampleDelayMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  statusIntervalMs?: number
  pollIntervalMs?: number
  holderWatchMs?: number
  pingTimeoutMs?: number
  loadSignaturesFn?: typeof loadSignatures
  spawnTool?: SpawnToolFn
  resolveOwnerStartTime?: (pid: number) => Promise<string | null>
  resolveExecutionId?: (homeDir: string) => Promise<string | undefined>
  resolveMachineNameFn?: (homeDir: string) => Promise<string>
  isHolderAliveFn?: typeof isHolderAlive
  readLocalHeavyCheckFn?: typeof readLocalHeavyCheck
  stderr?: (line: string) => void
}

function buildSpawnEnv(
  base: Record<string, string | undefined>,
  overrides: Record<string, string> = {},
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined) result[key] = value
  }
  for (const [key, value] of Object.entries(overrides)) {
    result[key] = value
  }
  return result
}

function formatGb(rssMb: number): string {
  return `${(Math.max(0, rssMb) / 1024).toFixed(1)} GB`
}

function formatShortAge(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  if (totalSec < 60) return `${totalSec}s`
  const mins = Math.floor(totalSec / 60)
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  return `${hours}h${mins % 60}m`
}

function formatCommandSummary(tool: string, args: readonly string[]): string {
  const full = args.length > 0 ? `${tool} ${args.join(' ')}` : tool
  return full.length > MAX_COMMAND_CHARS ? full.slice(0, MAX_COMMAND_CHARS) : full
}

function formatWaitingLine(
  machine: string,
  key: string,
  elapsedMs: number,
  waitMs: number,
  nowMs: number,
  holder?: HeavyHolder,
  reason?: string,
): string {
  const waitedSec = Math.max(0, Math.floor(elapsedMs / 1000))
  const maxSec = Math.max(0, Math.round(waitMs / 1000))
  if (holder) {
    const age = formatShortAge(nowMs - holder.startedAt)
    return `876-guard: waiting for capacity on ${machine} (${key}, ${waitedSec}s/${maxSec}s): behind ${holder.key} (pid ${holder.pid}, ${formatGb(holder.rssMb)}, ${age}, ${holder.who})`
  }
  return `876-guard: waiting for capacity on ${machine} (${key}, ${waitedSec}s/${maxSec}s): ${reason ?? 'queued'}`
}

/** Execute the resolved tool transparently, forwarding terminal streams and exit codes. */
export async function defaultSpawnTool(
  command: string,
  args: readonly string[],
  env: Record<string, string>,
  options: { heavy?: boolean } = {},
): Promise<number> {
  const useLinuxOomWrap =
    options.heavy === true && process.platform === 'linux' && env.EIGHT76_GUARD_OOM !== '0'
  const spawnFile = useLinuxOomWrap ? '/bin/sh' : command
  const spawnArgs = useLinuxOomWrap
    ? [
        '-c',
        `echo ${WORKER_OOM_SCORE_ADJ} > /proc/self/oom_score_adj 2>/dev/null || true; exec "$@"`,
        'eight76-guard',
        command,
        ...args,
      ]
    : [...args]

  const child = spawn(spawnFile, spawnArgs, {
    stdio: 'inherit',
    env,
  })

  let signalExit: number | undefined
  const onSigint = () => {
    signalExit = 130
    child.kill('SIGINT')
  }
  const onSigterm = () => {
    signalExit = 143
    child.kill('SIGTERM')
  }

  process.on('SIGINT', onSigint)
  process.on('SIGTERM', onSigterm)

  try {
    return await new Promise<number>((resolve) => {
      child.once('error', (error) => {
        process.stderr.write(`876-guard: failed to exec ${command}: ${error.message}\n`)
        resolve(127)
      })
      child.once('exit', (code, signal) => {
        if (code !== null) {
          resolve(code)
          return
        }
        const sigNum = signal ? constants.signals[signal] : undefined
        resolve(sigNum ? 128 + sigNum : (signalExit ?? 1))
      })
    })
  } finally {
    process.off('SIGINT', onSigint)
    process.off('SIGTERM', onSigterm)
  }
}

type WaitContext = {
  tool: string
  args: readonly string[]
  realTool: string
  env: Record<string, string | undefined>
  machine: string
  jobClass: 'check' | 'test' | 'build' | 'install'
  key: string
  waitMs: number
  startedAt: number
  deadline: number
  statusIntervalMs: number
  pollIntervalMs: number
  holderWatchMs: number
  proc?: string
  procSampleDelayMs?: number
  now: () => number
  sleep: (ms: number) => Promise<void>
  spawnTool: SpawnToolFn
  isHolderAliveFn: typeof isHolderAlive
  readLocalHeavyCheckFn: typeof readLocalHeavyCheck
  stderr: (line: string) => void
  matchSignature: (argv: readonly string[]) => { jobClass: 'check' | 'test' | 'build' | 'install'; key: string } | null
}

async function waitForHolderOrInterval(
  ctx: WaitContext,
  untilMs: number,
  holder?: HeavyHolder,
): Promise<void> {
  while (ctx.now() < untilMs) {
    if (holder) {
      const alive = await ctx.isHolderAliveFn(holder.pid, holder.startTime, ctx.proc).catch(() => true)
      if (!alive) return
    }
    const remaining = untilMs - ctx.now()
    if (remaining <= 0) return
    await ctx.sleep(Math.min(ctx.holderWatchMs, remaining))
  }
}

function toBusyHolder(holder: HeavyHolder | undefined, nowMs: number): HostBusyHolder | null {
  if (!holder) return null
  return {
    command: holder.command,
    pid: holder.pid,
    rssMb: holder.rssMb,
    elapsedMs: Math.max(0, nowMs - holder.startedAt),
    who: holder.who,
  }
}

function writeHostBusy(
  ctx: WaitContext,
  machine: string,
  holder?: HeavyHolder,
  retryAfterSec?: number,
  reason?: string,
): 75 {
  const nowMs = ctx.now()
  ctx.stderr(
    formatHostBusyBlock({
      machine,
      jobClass: ctx.jobClass,
      key: ctx.key,
      waitedMs: Math.max(0, nowMs - ctx.startedAt),
      holder: toBusyHolder(holder, nowMs),
      retryAfterSec,
      reason,
    }),
  )
  return 75
}

async function waitViaLocalProcFallback(
  ctx: WaitContext,
  reasonPrefix = 'daemon unavailable',
): Promise<number> {
  const readLocal = async (): Promise<HeavyCheckResult> =>
    ctx.readLocalHeavyCheckFn({
      machine: ctx.machine,
      ...(ctx.proc ? { proc: ctx.proc } : {}),
      sampleDelayMs: ctx.procSampleDelayMs ?? (ctx.proc ? 0 : 200),
      jobClass: ctx.jobClass,
      key: ctx.key,
      matchSignature: ctx.matchSignature,
    })

  let check: HeavyCheckResult
  try {
    check = await readLocal()
  } catch (error) {
    ctx.stderr(
      `876-guard: warning: ${reasonPrefix} and local host check failed (${(error as Error).message}); running ${ctx.tool} directly.`,
    )
    return ctx.spawnTool(ctx.realTool, ctx.args, buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
      heavy: true,
    })
  }

  let nextStatusAt = ctx.startedAt + ctx.statusIntervalMs
  while (nextStatusAt <= ctx.now()) nextStatusAt += ctx.statusIntervalMs

  while (check.busy) {
    if (ctx.waitMs <= 0 || ctx.now() >= ctx.deadline) {
      return writeHostBusy(
        ctx,
        check.machine || ctx.machine,
        check.holders[0],
        check.retryAfterSec,
        check.busyReason,
      )
    }

    if (ctx.now() >= nextStatusAt) {
      ctx.stderr(
        formatWaitingLine(
          check.machine || ctx.machine,
          ctx.key,
          ctx.now() - ctx.startedAt,
          ctx.waitMs,
          ctx.now(),
          check.holders[0],
          check.busyReason,
        ),
      )
      while (nextStatusAt <= ctx.now()) nextStatusAt += ctx.statusIntervalMs
    }

    const nextPollAt = Math.min(ctx.deadline, nextStatusAt, ctx.now() + ctx.pollIntervalMs)
    await waitForHolderOrInterval(ctx, nextPollAt, check.holders[0])

    try {
      check = await readLocal()
    } catch {
      break
    }
  }

  ctx.stderr(`876-guard: warning: ${reasonPrefix}; running ${ctx.tool} directly.`)
  return ctx.spawnTool(ctx.realTool, ctx.args, buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
    heavy: true,
  })
}

async function runWithDaemonQueue(
  ctx: WaitContext,
  client: DaemonClient,
  ownerStartTime: string,
  executionId?: string,
): Promise<number> {
  const request: HeavyRequest = {
    jobClass: ctx.jobClass,
    key: ctx.key,
    maxWaitMs: Math.max(1, ctx.waitMs),
    ownerPid: process.pid,
    ownerStartTime,
    provenance: 'guarded',
    command: formatCommandSummary(ctx.tool, ctx.args),
    ...(executionId ? { executionId } : {}),
    ...(ctx.env.PROJECTS_ROLE ? { role: ctx.env.PROJECTS_ROLE } : {}),
  }

  let status: HeavyStatus
  try {
    status = await client.call('heavy.enqueue', request, 15_000)
  } catch (error) {
    return waitViaLocalProcFallback(ctx, `daemon queue error (${(error as Error).message})`)
  }

  const jobId = status.id
  let expiredOnTimeout = false

  try {
    let nextStatusAt = ctx.startedAt + ctx.statusIntervalMs

    while (status.state === 'queued') {
      if (ctx.waitMs <= 0 || ctx.now() >= ctx.deadline) {
        expiredOnTimeout = true
        return writeHostBusy(
          ctx,
          status.machine ?? ctx.machine,
          status.holder,
          status.retryAfterSec,
          status.reason,
        )
      }

      if (ctx.now() >= nextStatusAt) {
        ctx.stderr(
          formatWaitingLine(
            status.machine ?? ctx.machine,
            ctx.key,
            ctx.now() - ctx.startedAt,
            ctx.waitMs,
            ctx.now(),
            status.holder,
            status.reason,
          ),
        )
        while (nextStatusAt <= ctx.now()) nextStatusAt += ctx.statusIntervalMs
      }

      const nextPollAt = Math.min(ctx.deadline, nextStatusAt, ctx.now() + ctx.pollIntervalMs)
      await waitForHolderOrInterval(ctx, nextPollAt, status.holder)

      try {
        status = await client.call('heavy.status', { id: jobId })
      } catch (error) {
        return waitViaLocalProcFallback(ctx, `daemon status error (${(error as Error).message})`)
      }
    }

    if (status.state === 'expired') {
      expiredOnTimeout = true
      return writeHostBusy(
        ctx,
        status.machine ?? ctx.machine,
        status.holder,
        status.retryAfterSec,
        status.reason,
      )
    }

    if (status.state !== 'admitted') {
      ctx.stderr(
        `876-guard: warning: guard returned ${status.state}${status.reason ? ` (${status.reason})` : ''}; running ${ctx.tool} directly.`,
      )
      return ctx.spawnTool(ctx.realTool, ctx.args, buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
        heavy: true,
      })
    }

    const started = await client
      .call('heavy.started', { id: jobId, pid: process.pid, startTime: ownerStartTime })
      .catch(() => undefined)

    if (!started) {
      ctx.stderr(`876-guard: warning: daemon lost before command start; running ${ctx.tool} directly.`)
      return ctx.spawnTool(ctx.realTool, ctx.args, buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
        heavy: true,
      })
    }

    if (!started.accepted) {
      const current = await client.call('heavy.status', { id: jobId }).catch(() => undefined)
      if (current?.state === 'expired') {
        expiredOnTimeout = true
        return writeHostBusy(
          ctx,
          current.machine ?? ctx.machine,
          current.holder,
          current.retryAfterSec,
          current.reason,
        )
      }
      ctx.stderr(`876-guard: warning: admission was withdrawn; running ${ctx.tool} directly.`)
      return ctx.spawnTool(ctx.realTool, ctx.args, buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
        heavy: true,
      })
    }

    return await ctx.spawnTool(
      ctx.realTool,
      ctx.args,
      buildSpawnEnv(ctx.env, { EIGHT76_HEAVY_ACTIVE: '1' }),
      { heavy: true },
    )
  } finally {
    await client
      .call('heavy.finish', { id: jobId, ...(expiredOnTimeout ? { expired: true } : {}) })
      .catch(() => undefined)
  }
}

/**
 * Guard entry runner for a wrapped CLI binary.
 * Resolves the underlying binary on PATH, checks bypass/signatures, coordinates admission, and exits 75 on timeout.
 */
export async function runGuard(
  tool: string,
  args: readonly string[],
  deps: GuardDependencies = {},
): Promise<number> {
  const env = deps.env ?? process.env
  const cwd = deps.cwd ?? process.cwd()
  const homeDir = deps.homeDir ?? env.HOME ?? homedir()
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? defaultSleep
  const spawnTool = deps.spawnTool ?? defaultSpawnTool
  const stderr =
    deps.stderr ??
    ((line: string) => {
      process.stderr.write(line.endsWith('\n') ? line : `${line}\n`)
    })

  let realTool: string
  try {
    realTool = resolveRealTool(tool, {
      pathEnv: env.PATH,
      selfPath: deps.selfPath,
      guardDirs: deps.guardDirs,
    })
  } catch (error) {
    stderr(error instanceof Error ? error.message : String(error))
    return error instanceof GuardToolNotFoundError ? error.exitCode : 127
  }

  if (env.EIGHT76_HEAVY_ACTIVE === '1' || env.EIGHT76_GUARD === 'off') {
    return spawnTool(realTool, args, buildSpawnEnv(env), { heavy: false })
  }

  const loadSignaturesFn = deps.loadSignaturesFn ?? loadSignatures
  let signatures
  try {
    signatures = await loadSignaturesFn(homeDir)
  } catch (error) {
    stderr(
      `876-guard: warning: invalid signature configuration (${(error as Error).message}); running ${tool} directly.`,
    )
    return spawnTool(realTool, args, buildSpawnEnv(env), { heavy: false })
  }

  const match = matchToolArgs(tool, args, { cwd, signatures })
  if (!match) {
    return spawnTool(realTool, args, buildSpawnEnv(env), { heavy: false })
  }

  try {
    const waitMs = parseGuardWaitMs(env.EIGHT76_GUARD_WAIT)
    const resolveMachine = deps.resolveMachineNameFn ?? resolveMachineName
    const machine = await resolveMachine(homeDir)
    const startedAt = now()
    const ctx: WaitContext = {
      tool,
      args,
      realTool,
      env,
      machine,
      jobClass: match.jobClass,
      key: match.key,
      waitMs,
      startedAt,
      deadline: startedAt + waitMs,
      statusIntervalMs: deps.statusIntervalMs ?? DEFAULT_STATUS_INTERVAL_MS,
      pollIntervalMs: deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      holderWatchMs: deps.holderWatchMs ?? DEFAULT_HOLDER_WATCH_MS,
      proc: deps.proc,
      procSampleDelayMs: deps.procSampleDelayMs,
      now,
      sleep,
      spawnTool,
      isHolderAliveFn: deps.isHolderAliveFn ?? isHolderAlive,
      readLocalHeavyCheckFn: deps.readLocalHeavyCheckFn ?? readLocalHeavyCheck,
      stderr,
      matchSignature: (argv) => {
        const sigMatch = matchCommandArgv(argv, { cwd, signatures })
        return sigMatch ? { jobClass: sigMatch.jobClass, key: sigMatch.key } : null
      },
    }

    const daemonDisabled = !deps.client && env.PROJECTS_DAEMON === 'off'
    const client = deps.client ?? createDaemonClient(daemonPaths(homeDir, env).socket)

    let daemonReachable = false
    if (!daemonDisabled) {
      try {
        await client.call('ping', {}, deps.pingTimeoutMs ?? DEFAULT_PING_TIMEOUT_MS)
        daemonReachable = true
      } catch {
        daemonReachable = false
      }
    }

    if (!daemonReachable) {
      return await waitViaLocalProcFallback(ctx)
    }

    const resolveStart = deps.resolveOwnerStartTime ?? processStartTime
    const ownerStartTime = await resolveStart(process.pid)
    if (!ownerStartTime) {
      stderr(`876-guard: warning: cannot read process start time; running ${tool} directly.`)
      return spawnTool(realTool, args, buildSpawnEnv(env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
        heavy: true,
      })
    }

    const resolveExec =
      deps.resolveExecutionId ??
      (async (dir: string) => (await resolveAncestorEntry(dir))?.executionId ?? undefined)
    const executionId = env.PROJECTS_EXECUTION_ID ?? (await resolveExec(homeDir).catch(() => undefined))

    return await runWithDaemonQueue(ctx, client, ownerStartTime, executionId)
  } catch (error) {
    stderr(
      `876-guard: warning: guard failed (${error instanceof Error ? error.message : String(error)}); running ${tool} directly.`,
    )
    return spawnTool(realTool, args, buildSpawnEnv(env, { EIGHT76_HEAVY_ACTIVE: '1' }), {
      heavy: true,
    })
  }
}
