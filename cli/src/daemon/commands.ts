import { readFleetContext, formatFleetContext } from '../fleet-context.js'
import { resolveDelegationApi } from './delegations.js'
import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { createPollBackoff } from './poll-backoff.js'
import { cpus, totalmem } from 'node:os'

import {
  createDaemonClient,
  DAEMON_LOCK_HELD_EXIT_CODE,
  daemonPaths,
  dropSessionEnv,
  ensureDaemon,
  formatChildLines,
  childStatusOf,
  formatWaitLine,
  formatHeadroom,
  formatWaitTimeout,
  formatStartupNotice,
  workerStartupNotice,
  SYSTEMD_UNIT,
  type WorkerStartupNotice,
  type DaemonClient,
  type DaemonEvent,
  type DaemonProcessSummary,
  type LaunchAdmission,
} from '@876/projects/agent-daemon'
import {
  findLiveSessionByNativeRef,
  PARENT_SESSION_ENV,
  parseParentSession,
  readMachineId,
  resolveAncestorEntry,
  resolveParentSessionExecution,
} from '@876/projects/agent-lineage'
import { readOfflineExecution } from './offline-executions.js'
import { OFFLINE_EXECUTION_ENV } from './child-env.js'
import type { AgentSession, QuotaCheckIn } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { agentRuntimeProvenance } from '../version.js'
import { resolveDaemonApi, type DaemonApi } from './api.js'
import {
  formatAdmissionHold,
  normalizeQueuedAdmission,
} from './delegate-admission.js'
import { daemonEntryOf } from './hook.js'
import { createLogger, runDaemon } from './index.js'
import { eight76Launcher, localToolsRepo } from '../local-tools-paths.js'
import { readRefreshRecord } from './local-tools-refresh.js'
import {
  describeToolsStatus,
  formatToolsStatus,
  readInstalledTools,
} from './tools-status.js'
import { readLock, releaseDaemon, type LockRecord } from './lock.js'
import { heavyConcurrencyLimit, defaultWorkerMemoryMaxMb } from './queue.js'
import { guardScriptBeside } from './guard-bin.js'
import {
  execRunner,
  installService,
  runningServiceManager,
  uninstallService,
  type ServiceRunner,
} from './service.js'
import { isProcessAlive } from './watcher.js'
import { waitExitCode, workerEndReason } from './exit-reasons.js'
import {
  createLocalAccountQuotaChecker,
  DEFAULT_WAIT_INACTIVITY_MS,
  finalReportEvent,
  inactivityTimeoutEvent,
  latestWorkerActivityMs,
  normalizeLaunchHarness,
  parseIsoMs,
  parseWaitDurationMs,
  processGoneEvent,
  quotaWaitEvent,
  waitReasonFor,
  type AccountQuotaChecker,
} from './wait-health.js'

export interface DaemonOutput {
  log(message: string): void
}

const flag = (args: string[], name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const DEFAULT_WAIT_MS = 30 * 60_000
const API_POLL_MS = 5000
const CANCEL_TIMEOUT_MS = 30_000
export const DAEMON_START_PING_TIMEOUT_MS = 10_000
export const DAEMON_START_PING_INTERVAL_MS = 250
const TERMINAL = new Set(['exited', 'lost', 'startup_failed', 'cancelled'])

export type CommandDaemonDeps = {
  ensureDaemon?: typeof ensureDaemon
  clientFor?: (env: HostEnvironment) => Pick<DaemonClient, 'call'>
  pingTimeoutMs?: number
  pingIntervalMs?: number
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

export async function waitForDaemonPing<T extends { pid: number }>(
  pingFn: () => Promise<T | null>,
  options: {
    timeoutMs?: number
    intervalMs?: number
    sleepFn?: (ms: number) => Promise<void>
    now?: () => number
  } = {}
): Promise<T | null> {
  const timeoutMs = options.timeoutMs ?? DAEMON_START_PING_TIMEOUT_MS
  const intervalMs = options.intervalMs ?? DAEMON_START_PING_INTERVAL_MS
  const sleepFn = options.sleepFn ?? sleep
  const now = options.now ?? Date.now
  const deadline = now() + timeoutMs
  while (true) {
    const result = await pingFn().catch(() => null)
    if (result) return result
    const remaining = deadline - now()
    if (remaining <= 0) return null
    await sleepFn(Math.min(intervalMs, remaining))
  }
}

const clientFor = (env: HostEnvironment) =>
  createDaemonClient(daemonPaths(env.homeDir, process.env).socket)

async function waitForDaemonExit(
  lockFile: string,
  holder: LockRecord | null,
  timeoutMs: number
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (holder && holder.pid !== process.pid) {
      if (!(await isProcessAlive(holder.pid, holder.startTime))) return true
    } else if (!(await readLock(lockFile))) {
      return true
    }
    await sleep(40)
  }
  if (holder && holder.pid !== process.pid) {
    return !(await isProcessAlive(holder.pid, holder.startTime))
  }
  return !(await readLock(lockFile))
}

function signalPid(
  pid: number,
  signal: 'SIGTERM' | 'SIGKILL'
): 'sent' | 'dead' {
  try {
    process.kill(pid, signal)
    return 'sent'
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return 'dead'
    throw error
  }
}

async function startDaemon(
  env: HostEnvironment,
  out: DaemonOutput,
  daemonEntry: string,
  deps: CommandDaemonDeps
): Promise<number> {
  const paths = daemonPaths(env.homeDir, process.env)
  const holder = await readLock(paths.lock)
  if (holder && (await isProcessAlive(holder.pid, holder.startTime))) {
    const ping = await clientFor(env)
      .call('ping', {}, 500)
      .catch(() => null)
    out.log(
      ping
        ? `daemon is already running, pid ${holder.pid}; refusing to start a second instance`
        : `daemon process ${holder.pid} is already alive without a working socket; run eight76 daemon stop first`
    )
    return 1
  }
  const client = await (deps.ensureDaemon ?? ensureDaemon)({
    homeDir: env.homeDir,
    daemonEntry,
    env: process.env,
  })
  const pingClient = client ?? (deps.clientFor ?? clientFor)(env)
  const ping = await waitForDaemonPing(
    () => pingClient.call('ping', {}, 500).catch(() => null),
    {
      timeoutMs: deps.pingTimeoutMs ?? DAEMON_START_PING_TIMEOUT_MS,
      intervalMs: deps.pingIntervalMs ?? DAEMON_START_PING_INTERVAL_MS,
      sleepFn: deps.sleep,
      now: deps.now,
    }
  )
  if (!ping) {
    out.log('The daemon is not running and could not be started.')
    return 1
  }
  out.log(`daemon running, pid ${ping.pid}`)
  return 0
}

async function stopDaemon(
  env: HostEnvironment,
  out: DaemonOutput
): Promise<number> {
  const paths = daemonPaths(env.homeDir, process.env)
  const holder = await readLock(paths.lock)
  const externalPid =
    holder !== null && holder.pid !== process.pid ? holder : null
  const aliveBefore =
    externalPid !== null &&
    (await isProcessAlive(externalPid.pid, externalPid.startTime))
  const socketOk = await clientFor(env)
    .call('shutdown', {}, 1500)
    .then(
      () => true,
      () => false
    )
  if (!socketOk && !aliveBefore) {
    if (externalPid) await releaseDaemon(paths, externalPid)
    out.log('daemon is not running')
    return 0
  }

  let exited = await waitForDaemonExit(paths.lock, holder, 2500)
  let signalSent: 'SIGTERM' | 'SIGKILL' | null = null
  if (!exited && externalPid) {
    if (signalPid(externalPid.pid, 'SIGTERM') === 'dead') {
      exited = true
    } else {
      signalSent = 'SIGTERM'
      exited = await waitForDaemonExit(paths.lock, externalPid, 2500)
    }
    if (!exited) {
      if (signalPid(externalPid.pid, 'SIGKILL') === 'dead') {
        exited = true
      } else {
        signalSent = 'SIGKILL'
        exited = await waitForDaemonExit(paths.lock, externalPid, 1500)
      }
    }
  }
  if (!exited && externalPid) {
    out.log(
      `failed to stop daemon pid ${externalPid.pid} (${signalSent ?? 'shutdown'} timed out)`
    )
    return 1
  }
  if (externalPid) await releaseDaemon(paths, externalPid)
  out.log(
    signalSent && externalPid
      ? `daemon stopped (${signalSent}, pid ${externalPid.pid})`
      : 'daemon stopping'
  )
  return 0
}

const VERSION_CHECK_TIMEOUT_MS = 10_000
const RESTART_RETRY_MS = 2000
const RESTART_PING_TIMEOUT_MS = 15_000

function serviceErrorText(error: unknown): string {
  if (error instanceof Error) {
    const stderr = 'stderr' in error ? error.stderr : undefined
    if (typeof stderr === 'string' && stderr.trim()) return stderr.trim()
    const stdout = 'stdout' in error ? error.stdout : undefined
    if (typeof stdout === 'string' && stdout.trim()) return stdout.trim()
    if (error.message.trim()) return error.message.trim()
  }
  return String(error).trim()
}

/** Null when the installed build answers `--version`, else why it does not run. */
export async function checkInstalledBuild(
  launcher: string,
  run: typeof execFile = execFile
): Promise<string | null> {
  return new Promise((resolve) => {
    run(
      launcher,
      ['--version'],
      { timeout: VERSION_CHECK_TIMEOUT_MS },
      (error, _stdout, stderr) =>
        resolve(error ? String(stderr).trim() || error.message : null)
    )
  })
}

export type RestartDeps = {
  checkBuild: () => Promise<string | null>
  stop: () => Promise<number>
  start: () => Promise<number>
  /** Whether a daemon answers, whoever started it. */
  answers: () => Promise<boolean>
  sleep: (ms: number) => Promise<void>
  /** Writes to the daemon log, which outlives the terminal this runs in. */
  log: (message: string) => Promise<void> | void
  /** Runs systemctl for an installed daemon service. */
  runner?: ServiceRunner
  /** Host platform; defaults to the running process. */
  platform?: NodeJS.Platform
  /** Clock used while waiting for the restarted service to answer. */
  now?: () => number
  /** Interval between pings while waiting for the restarted service. */
  pingIntervalMs?: number
}

/**
 * Restarts the installed systemd service when one runs. Otherwise stops the
 * daemon and starts the installed build. A build that does not run leaves the
 * running daemon alone.
 */
export async function restartDaemon(
  out: DaemonOutput,
  deps: RestartDeps
): Promise<number> {
  const problem = await deps.checkBuild()
  if (problem !== null) {
    const line = `daemon restart: the installed build does not run, so the running daemon was left alone: ${problem}`
    out.log(line)
    await deps.log(line)
    return 1
  }
  const runner = deps.runner
  if (runner) {
    const manager = await runningServiceManager(
      runner,
      deps.platform ?? process.platform
    )
    if (manager !== null) {
      const args =
        manager === 'user'
          ? ['--user', 'restart', SYSTEMD_UNIT]
          : ['restart', SYSTEMD_UNIT]
      try {
        await runner('systemctl', args)
      } catch (error) {
        const line = `daemon restart: ${serviceErrorText(error) || 'systemctl refused the restart'}`
        out.log(line)
        await deps.log(line)
        return 1
      }
      const ping = await waitForDaemonPing(
        async () => ((await deps.answers()) ? { pid: 0 } : null),
        {
          timeoutMs: RESTART_PING_TIMEOUT_MS,
          intervalMs: deps.pingIntervalMs ?? DAEMON_START_PING_INTERVAL_MS,
          sleepFn: deps.sleep,
          now: deps.now,
        }
      )
      if (!ping) {
        const line = `daemon restart: the installed service did not answer within ${RESTART_PING_TIMEOUT_MS / 1000} s`
        out.log(line)
        await deps.log(line)
        return 1
      }
      return 0
    }
  }
  const stopped = await deps.stop()
  if (stopped !== 0) return stopped
  // The service manager may have started the daemon first; that is a restart too.
  const start = async () => {
    const code = await deps.start()
    return code !== 0 && (await deps.answers()) ? 0 : code
  }
  if ((await start()) === 0) return 0
  await deps.sleep(RESTART_RETRY_MS)
  const code = await start()
  if (code !== 0)
    await deps.log(
      'daemon restart: the daemon was stopped and could not be started again; run eight76 daemon start'
    )
  return code
}

export async function commandDaemon(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[],
  deps: CommandDaemonDeps = {}
): Promise<number> {
  const [action, ...rest] = args
  const json = rest.includes('--json')
  const daemonEntry = daemonEntryOf(process.argv[1] ?? '')
  switch (action) {
    case 'run': {
      // A daemon started from inside a session must not hand that session's
      // variables to every worker it launches (and systemd cannot unset by prefix).
      dropSessionEnv(process.env)
      const { version, commit } = agentRuntimeProvenance()
      let guardScript: string | null = null
      try {
        guardScript = guardScriptBeside(realpathSync(process.argv[1] ?? ''))
      } catch {
        /* Started without a resolvable entry; workers run unguarded. */
      }
      const daemon = await runDaemon({
        homeDir: env.homeDir,
        env: process.env,
        version,
        commit,
        workerScopes: true,
        maxWorkers: heavyConcurrencyLimit(cpus().length),
        workerMemoryMaxMb: defaultWorkerMemoryMaxMb(totalmem() / 1024 / 1024),
        ...(guardScript ? { guardScript } : {}),
      })
      if (!daemon) return DAEMON_LOCK_HELD_EXIT_CODE
      // Survive controlling-terminal / SSH session hangups when started without systemd.
      const ignoreHup = () => undefined
      process.on('SIGHUP', ignoreHup)
      try {
        for (const signal of ['SIGINT', 'SIGTERM'] as const)
          process.once(signal, () => void daemon.stop())
        await daemon.stopped
      } finally {
        process.off('SIGHUP', ignoreHup)
      }
      return 0
    }
    case 'start':
      return startDaemon(env, out, daemonEntry, deps)
    case 'stop':
      return stopDaemon(env, out)
    case 'restart': {
      const paths = daemonPaths(env.homeDir, process.env)
      return restartDaemon(out, {
        checkBuild: () => checkInstalledBuild(eight76Launcher(env.homeDir)),
        stop: () => stopDaemon(env, out),
        start: () => startDaemon(env, out, daemonEntry, deps),
        answers: () =>
          clientFor(env)
            .call('ping', {}, 500)
            .then(
              () => true,
              () => false
            ),
        sleep: deps.sleep ?? sleep,
        now: deps.now,
        pingIntervalMs: deps.pingIntervalMs,
        runner: execRunner,
        platform: env.platform,
        log: createLogger(paths.log),
      })
    }
    case 'status': {
      const client = clientFor(env)
      try {
        const [ping, status] = await Promise.all([
          client.call('ping', {}),
          client.call('status', {}),
        ])
        const localTools = await readRefreshRecord(
          daemonPaths(env.homeDir, process.env).dir
        )
        const commit = ping.commit ?? 'unknown'
        const toolsRepo = localToolsRepo(env.homeDir)
        const toolsStatus = describeToolsStatus({
          running: commit,
          ...(await readInstalledTools(toolsRepo)),
          refresh: localTools,
        })
        if (json)
          out.log(
            JSON.stringify({
              running: true,
              ...ping,
              ...status,
              commit,
              localTools,
              tools: toolsStatus,
            })
          )
        else {
          out.log(
            `daemon running, pid ${ping.pid}, version ${ping.version}, build ${commit}`
          )
          out.log(
            `${status.processes.length} processes, outbox ${status.outboxDepth}, ${status.memoryRssMb} MB`
          )
          if (status.headroom) out.log(formatHeadroom(status.headroom))
          if (status.lastApiError)
            out.log(`last API error: ${status.lastApiError}`)
          if (status.machineHeartbeat?.error)
            out.log(`last machine publication error: ${status.machineHeartbeat.error}`)
          if (status.mirror) {
            out.log(`${status.mirror.sessions} mirrored sessions`)
            for (const failure of status.mirror.failures)
              out.log(
                `mirror: ${failure.call} of ${failure.session} failed: ${failure.code}`
              )
          }
          for (const line of formatToolsStatus(toolsStatus)) out.log(line)
          for (const proc of status.processes) {
            const state =
              proc.phase === 'running' && proc.unobserved
                ? 'running (unobserved)'
                : proc.phase
            out.log(
              `  ${proc.executionId ?? proc.nativeRef ?? proc.pid} ${proc.managed ? 'managed' : 'observed'} ${state}`
            )
            if (proc.startupNotice)
              out.log(`    ${formatStartupNotice(proc.executionId ?? proc.nativeRef ?? '-', proc.startupNotice)}`)
          }
          for (const launch of status.installing ?? [])
            out.log(`  ${launch.executionId} managed installing packages in ${launch.cwd}`)
        }
        return 0
      } catch {
        out.log(
          json ? JSON.stringify({ running: false }) : 'daemon is not running'
        )
        return 1
      }
    }
    case 'install':
    case 'uninstall': {
      const base = {
        homeDir: env.homeDir,
        platform: process.platform,
        uid: process.getuid?.() ?? 0,
      }
      const file =
        action === 'install'
          ? await installService({
              ...base,
              node: process.execPath,
              daemonEntry,
              path: process.env.PATH ?? '',
            })
          : await uninstallService(base)
      out.log(`${action === 'install' ? 'installed' : 'removed'} ${file}`)
      return 0
    }
    default:
      out.log('Usage: eight76 daemon <run|start|stop|restart|status|install|uninstall>')
      return 2
  }
}

export type CallingExecutionLookup = {
  /** Live API lookups; defaults to the daemon API from saved credentials. */
  api?: Pick<DaemonApi, 'liveSessions' | 'sessionLookup'> | null
  env?: Record<string, string | undefined>
}

/** Resolves a PROJECTS_PARENT_SESSION value to its live execution. */
export async function resolveParentSessionValue(
  homeDir: string,
  value: string | undefined,
  lookup: CallingExecutionLookup = {}
): Promise<string | null> {
  if (!value?.trim()) return null
  let api: CallingExecutionLookup['api'] | undefined = lookup.api
  const daemonApi = async () =>
    api === undefined
      ? (api = await resolveDaemonApi(homeDir).catch(() => null))
      : api
  return resolveParentSessionExecution(homeDir, value, {
    isLive: async (executionId) => {
      const found = await (await daemonApi())?.sessionLookup?.(executionId)
      if (!found || found.status === 'unreadable') return true
      return found.status === 'found' && found.session.state !== 'ended'
    },
    lookupNativeRef: async (nativeRef) => {
      const live = await (await daemonApi())?.liveSessions?.()
      return live
        ? (findLiveSessionByNativeRef(live, nativeRef)?.id ?? null)
        : null
    },
  })
}

/**
 * The execution of the current session: flag, parent/execution env, offline
 * record, the hook-exported PROJECTS_PARENT_SESSION, then the pid registry.
 */
export async function resolveCallingExecutionId(
  homeDir: string,
  explicitParent?: string,
  lookup: CallingExecutionLookup = {}
): Promise<string | null> {
  const env = lookup.env ?? process.env
  if (explicitParent?.trim()) return explicitParent.trim()
  if (env.PROJECTS_PARENT_EXECUTION_ID?.trim())
    return env.PROJECTS_PARENT_EXECUTION_ID.trim()
  // PROJ-208: PROJECTS_EXECUTION_ID can be inherited by a shell that outlives
  // the session it named (tmux server env, reused terminals). The hook-exported
  // harness ref names the session actually running this command, so it wins.
  const hooked = parseParentSession(env[PARENT_SESSION_ENV]?.trim())
  if (env.PROJECTS_EXECUTION_ID?.trim() && hooked && 'nativeRef' in hooked) {
    const resolved = await resolveParentSessionValue(
      homeDir,
      env[PARENT_SESSION_ENV],
      lookup
    )
    if (resolved) return resolved
  }
  return (
    env.PROJECTS_EXECUTION_ID?.trim() ||
    (
      await readOfflineExecution(
        homeDir,
        env[OFFLINE_EXECUTION_ENV] ?? ''
      ).catch(() => null)
    )?.executionId ||
    (await resolveParentSessionValue(
      homeDir,
      env[PARENT_SESSION_ENV],
      lookup
    )) ||
    (await resolveAncestorEntry(homeDir))?.executionId ||
    null
  )
}

/** The execution of the current session: environment, then pid registry. */
async function currentExecution(env: HostEnvironment, args: string[]) {
  return resolveCallingExecutionId(env.homeDir, flag(args, '--parent'))
}

export const terminalLine = (session: AgentSession): DaemonEvent | null => {
  const ended = session.endedAt != null || session.state === 'ended'
  let status: string | null =
    session.processStatus && TERMINAL.has(session.processStatus)
      ? session.processStatus
      : null
  if (!status && ended) {
    status =
      session.outcome === 'canceled' ||
      session.endReason?.reason === 'canceled'
        ? 'cancelled'
        : 'exited'
  }
  if (!status || !TERMINAL.has(status)) return null
  const endReason =
    (session.endReason?.reason as DaemonEvent['endReason']) ?? null
  const waitReason = waitReasonFor({
    runtimeStatus: status as DaemonEvent['runtimeStatus'],
    endReason,
  })
  return {
    seq: 0,
    executionId: session.id,
    parentExecutionId: session.parentId,
    runtimeStatus: status as DaemonEvent['runtimeStatus'],
    endReason,
    ...(waitReason ? { waitReason } : {}),
    ...(session.endReason?.detail
      ? { endDetail: session.endReason.detail }
      : {}),
    reportId: session.report?.id ?? null,
  }
}

export type WaitDeps = {
  client?: DaemonClient
  api?: DaemonApi | null
  pollMs?: number
  /** Silence limit before returning `inactivity-timeout`; 0 disables. */
  inactivityTimeoutMs?: number
  now?: () => number
  machineId?: string | null
  isProcessAlive?: (pid: number, startTime: string | null) => Promise<boolean>
  checkAccountQuota?: AccountQuotaChecker
  readQuota?: () => Promise<QuotaCheckIn>
  warnings?: string[]
  /** Initial admission verdict from `delegate --wait`; tracked and reported in text and JSON. */
  admission?: LaunchAdmission
}

function resolveInactivityTimeoutMs(
  args: string[],
  deps: WaitDeps
): { ok: true; ms: number } | { ok: false; error: string } {
  const rawFlag = flag(args, '--inactivity-timeout') ?? flag(args, '--stall-timeout')
  if (rawFlag !== undefined) {
    const parsed = parseWaitDurationMs(rawFlag)
    if (parsed === null) {
      return {
        ok: false,
        error:
          'Invalid --inactivity-timeout: pass a non-negative duration (e.g. 600000, 5m, 30s) or 0 to disable.',
      }
    }
    return { ok: true, ms: parsed }
  }
  if (deps.inactivityTimeoutMs !== undefined) {
    if (
      !Number.isFinite(deps.inactivityTimeoutMs) ||
      deps.inactivityTimeoutMs < 0
    ) {
      return {
        ok: false,
        error:
          'Invalid --inactivity-timeout: pass a non-negative duration (e.g. 600000, 5m, 30s) or 0 to disable.',
      }
    }
    return { ok: true, ms: deps.inactivityTimeoutMs }
  }
  const rawEnv = process.env.PROJECTS_WAIT_INACTIVITY_MS
  if (rawEnv !== undefined && rawEnv.trim() !== '') {
    const parsed = parseWaitDurationMs(rawEnv)
    if (parsed !== null) return { ok: true, ms: parsed }
  }
  return { ok: true, ms: DEFAULT_WAIT_INACTIVITY_MS }
}

function indexLocalProcesses(
  processes: readonly DaemonProcessSummary[] | null
): Map<string, DaemonProcessSummary> {
  const map = new Map<string, DaemonProcessSummary>()
  if (!processes) return map
  for (const proc of processes) {
    if (!proc.executionId) continue
    const existing = map.get(proc.executionId)
    if (
      !existing ||
      (proc.managed && !existing.managed) ||
      (proc.phase !== 'finalized' && existing.phase === 'finalized')
    ) {
      map.set(proc.executionId, proc)
    }
  }
  return map
}

function finalizedLocalEvent(proc: DaemonProcessSummary): DaemonEvent {
  const runtimeStatus = (proc.runtimeStatus ?? 'exited') as DaemonEvent['runtimeStatus']
  const endReason = (proc.endReason as DaemonEvent['endReason']) ?? null
  const waitReason = waitReasonFor({ runtimeStatus, endReason })
  return {
    seq: 0,
    executionId: proc.executionId,
    parentExecutionId: proc.parentExecutionId,
    runtimeStatus,
    endReason,
    ...(waitReason ? { waitReason } : {}),
    reportId: proc.reportId,
  }
}

export async function commandWait(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[],
  deps: WaitDeps = {}
): Promise<number> {
  const executionId = args.find(
    (arg, index) =>
      !arg.startsWith('--') &&
      ![
        '--timeout',
        '--parent',
        '--inactivity-timeout',
        '--stall-timeout',
        '--since',
      ].includes(args[index - 1] ?? '')
  )
  const any = args.includes('--any')
  const json = args.includes('--json')
  const sinceNow = flag(args, '--since') === 'now'
  if (args.includes('--since') && (!sinceNow || !any || executionId)) {
    out.log('Use --since now with wait --any.')
    return 2
  }
  if (!executionId && !any) {
    out.log(
      'Usage: eight76 wait <executionId> | --any [--since now] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]'
    )
    return 2
  }
  const parentId = executionId ? null : await currentExecution(env, args)
  if (!executionId && !parentId) {
    out.log('No current session: pass --parent <executionId>.')
    return 2
  }
  const rawTimeout = flag(args, '--timeout')
  const timeoutMs =
    rawTimeout !== undefined ? Number(rawTimeout) : DEFAULT_WAIT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    out.log('Invalid --timeout: pass a non-negative number of milliseconds.')
    return 2
  }
  const inactivity = resolveInactivityTimeoutMs(args, deps)
  if (!inactivity.ok) {
    out.log(inactivity.error)
    return 2
  }
  const inactivityTimeoutMs = inactivity.ms
  const now = deps.now ?? Date.now
  const pollMs = deps.pollMs ?? API_POLL_MS
  const client = deps.client ?? clientFor(env)
  const api =
    deps.api !== undefined ? deps.api : await resolveDaemonApi(env.homeDir)
  const localMachineId =
    deps.machineId !== undefined
      ? deps.machineId
      : await readMachineId(env.homeDir).catch(() => null)
  const checkAlive = deps.isProcessAlive ?? isProcessAlive
  const checkAccountQuota =
    deps.checkAccountQuota ??
    createLocalAccountQuotaChecker(env.homeDir, () => Math.floor(now() / 1000))
  const started = now()
  const activeStartup = new Map<string, WorkerStartupNotice>()
  const lastStartupText = new Map<string, string>()
  let latestAdmission: LaunchAdmission | undefined = deps.admission
  let wasQueued = deps.admission?.decision === 'queued'
  let lastQueuedKey: string | null =
    deps.admission?.decision === 'queued'
      ? formatAdmissionHold(deps.admission)
      : null
  const fleetContextForResult = async () => readFleetContext(
    await resolveDelegationApi(env.homeDir).catch(() => null), Math.floor(now() / 1000)
  )
  const print = async (event: DaemonEvent) => {
    const fleetContext = await fleetContextForResult()
    const waitReason = waitReasonFor(event)
    const normalized: DaemonEvent =
      waitReason && !event.waitReason ? { ...event, waitReason } : event
    const quota = await deps.readQuota?.()
    const ended = normalized.endReason
      ? workerEndReason({
          endReason: normalized.endReason,
          endDetail: normalized.endDetail,
        })
      : null
    if (json) {
      out.log(
        JSON.stringify({
          ...normalized,
          fleetContext,
          reason: normalized.waitReason ?? normalized.endReason ?? null,
          ...(ended ? { workerEndReason: ended } : {}),
          ...(latestAdmission ? { admission: latestAdmission } : {}),
          ...(quota ? { quota } : {}),
          ...(deps.warnings?.length ? { warnings: deps.warnings } : {}),
        })
      )
    } else {
      out.log(`${formatWaitLine(normalized)}\n${formatFleetContext(fleetContext)}`)
      if (ended === 'quota' && quota) out.log(quota.text)
      else if (quota) out.log(quota.text)
    }
    // An event that is not an end (a report, a status line) keeps exit 0; a stall is not a success.
    return ended
      ? waitExitCode(ended)
      : normalized.waitReason === 'inactivity-timeout'
        ? 1
        : 0
  }
  const printTimeout = async (waitedMs: number, running: number) => {
    const fleetContext = await fleetContextForResult()
    if (json) {
      out.log(
        JSON.stringify({
          timedOut: true,
          fleetContext,
          reason: 'timeout',
          waitedMs,
          running,
          ...(executionId ? { executionId } : { parentExecutionId: parentId }),
          ...(latestAdmission ? { admission: latestAdmission } : {}),
          ...(activeStartup.size ? {
            startupNotices: [...activeStartup].map(([id, notice]) => ({ executionId: id, ...notice })),
          } : {}),
        })
      )
    } else {
      const hold =
        latestAdmission?.decision === 'queued'
          ? ` (${formatAdmissionHold(latestAdmission)})`
          : ''
      out.log(`${formatWaitTimeout(waitedMs, running)}${hold}\n${formatFleetContext(fleetContext)}`)
    }
  }

  // For --any, first return any unconsumed daemon event immediately, then record
  // children already terminal or final-reported on the API so earlier finished
  // children never satisfy subsequent --any waits while another child is still running.
  const baselineApiTerminal = new Set<string>()
  if (!executionId && parentId) {
    const immediate = await client
      .call('events.next', { timeoutMs: 0, parentExecutionId: parentId, ...(sinceNow ? { sinceMs: started } : {}) }, 2000)
      .then((result) => result.event)
      .catch(() => null)
    if (immediate) {
      return await print(immediate)
    }
    const parentSession = await (api
      ? api.wholeSession(parentId).catch(() => null)
      : Promise.resolve(null))
    const initialChildren = parentSession?.children ?? []
    for (const child of initialChildren) {
      if (terminalLine(child) || finalReportEvent(child)) {
        const endedAt = Math.max(parseIsoMs(child.endedAt) ?? 0, parseIsoMs(child.report?.submittedAt) ?? 0)
        if (!sinceNow || endedAt < Math.floor(started / 1000) * 1000)
          baselineApiTerminal.add(child.id)
      }
    }
    const hasLiveApiChild = initialChildren.some(
      (child) => !baselineApiTerminal.has(child.id)
    )
    // Only exit early when the server confirmed zero live children (not on a transient API outage)
    // and the local daemon also succeeded and confirmed zero live local children.
    if (!sinceNow && parentSession !== null && !hasLiveApiChild) {
      const daemonCheck = await client
        .call('children', { parentExecutionId: parentId }, 1500)
        .then((res) => ({
          ok: true as const,
          live: res.children.some(
            (child) =>
              child.phase === 'queued' ||
              child.phase === 'running' ||
              child.phase === 'exited'
          ),
        }))
        .catch(() => ({ ok: false as const, live: false }))
      if (daemonCheck.ok && !daemonCheck.live) {
        await printTimeout(now() - started, 0)
        return 2
      }
    }
  }

  const seenLocalRunning = new Set<string>()
  const observedActivityAt = new Map<string, number>()
  const firstObservedAt = new Map<string, number>()
  const checkStep =
    inactivityTimeoutMs > 0
      ? Math.min(pollMs, Math.max(50, Math.floor(inactivityTimeoutMs / 2)))
      : pollMs
  let iteration = 0
  // The local daemon answers every slice; the server is asked on a backoff
  // (checkStep, doubling to 12x, a minute) that restarts when local processes
  // change.
  const remoteBackoff = createPollBackoff({
    minMs: checkStep,
    maxMs: checkStep * 12,
  })
  let remoteDueAt = 0
  let remoteCache: AgentSession[] = []
  let localSignature = ''

  do {
    const remaining = Math.max(0, timeoutMs - (now() - started))
    const slice = iteration === 0 ? 0 : Math.min(checkStep, remaining)
    iteration += 1
    let daemonError = false
    const event = await client
      .call(
        'events.next',
        {
          timeoutMs: slice,
          ...(sinceNow ? { sinceMs: started } : {}),
          ...(executionId ? { executionId } : { parentExecutionId: parentId! }),
        },
        slice + 2000
      )
      .then((result) => result.event)
      .catch(() => {
        daemonError = true
        return null
      })
    if (event) {
      return await print(event)
    }

    const daemonProcesses = daemonError
      ? null
      : await client
          .call('status', {}, 1500)
          .then((res) => (Array.isArray(res?.processes) ? res.processes : null))
          .catch(() => null)
    const localByExec = indexLocalProcesses(daemonProcesses)

    const signature = JSON.stringify(
      (daemonProcesses ?? []).map((proc) => [
        proc.executionId,
        proc.phase,
        proc.runtimeStatus,
      ])
    )
    if (signature !== localSignature) {
      localSignature = signature
      remoteBackoff.reset()
      remoteDueAt = 0
    }
    if (now() >= remoteDueAt) {
      remoteCache = executionId
        ? await (api
            ? api
                .wholeSession(executionId)
                .then((s) => (s ? [s] : []))
                .catch(() => [])
            : Promise.resolve([]))
        : ((await (api && parentId
            ? api.wholeSession(parentId).catch(() => null)
            : Promise.resolve(null)))?.children ?? [])
      remoteDueAt = now() + remoteBackoff.next()
    }
    const remoteSessions: AgentSession[] = remoteCache
    const sessionById = new Map<string, AgentSession>()
    for (const session of remoteSessions) {
      if (!executionId && baselineApiTerminal.has(session.id)) continue
      if (
        sinceNow &&
        !firstObservedAt.has(session.id) &&
        (terminalLine(session) || finalReportEvent(session)) &&
        Math.max(
          parseIsoMs(session.endedAt) ?? 0,
          parseIsoMs(session.report?.submittedAt) ?? 0
        ) < Math.floor(started / 1000) * 1000
      ) {
        baselineApiTerminal.add(session.id)
        continue
      }
      sessionById.set(session.id, session)
    }

    const candidateIds: string[] = []
    if (executionId) {
      candidateIds.push(executionId)
    } else {
      const seen = new Set<string>()
      for (const id of sessionById.keys()) {
        seen.add(id)
        candidateIds.push(id)
      }
      for (const proc of daemonProcesses ?? []) {
        if (
          proc.executionId &&
          proc.parentExecutionId === parentId &&
          !baselineApiTerminal.has(proc.executionId) &&
          !seen.has(proc.executionId)
        ) {
          seen.add(proc.executionId)
          candidateIds.push(proc.executionId)
        }
      }
    }

    const present = new Set(candidateIds)
    for (const id of activeStartup.keys()) if (!present.has(id)) activeStartup.delete(id)
    const checkNow = now()
    for (const id of candidateIds) {
      const session = sessionById.get(id) ?? null
      const local = localByExec.get(id) ?? null

      // 1. Daemon already finalized the targeted or observed execution (race with events.next).
      if ((executionId || seenLocalRunning.has(id)) && local?.phase === 'finalized') {
        return await print(finalizedLocalEvent(local))
      }

      // 2. Final report filed on 876 Projects (even if the harness process is lingering).
      let reportEvent = finalReportEvent(session, null, id, parentId)
      if (!reportEvent && executionId && session?.report === undefined && api) {
        const reports = await api.reports(executionId).catch(() => null)
        reportEvent = finalReportEvent(session, reports, id, parentId)
      }
      if (reportEvent) {
        return await print(reportEvent)
      }

      const queued = local ? local.phase === 'queued' : session?.processStatus === 'pending'
      let nextAdmission: LaunchAdmission | undefined
      if (queued) {
        if (local?.admission) {
          nextAdmission = normalizeQueuedAdmission({
            admission: local.admission,
            queuedReason: local.queuedReason ?? undefined,
            suggestedMachines: latestAdmission?.suggestedMachines,
          })
        } else if (local?.queuedReason) {
          nextAdmission = normalizeQueuedAdmission({
            queuedReason: local.queuedReason,
            machineId: latestAdmission?.machineId,
            machineLabel: latestAdmission?.machineLabel,
            suggestedMachines: latestAdmission?.suggestedMachines,
          })
        } else if (!local && api?.executionBoard) {
          const board = await api.executionBoard().catch(() => null)
          const match = board?.machines
            .flatMap((machine) =>
              machine.requests.map((req, index) => ({
                machine,
                req,
                queuePosition: index + 1,
              }))
            )
            .find((item) => item.req.key === id)
          if (match) {
            nextAdmission = normalizeQueuedAdmission({
              admission: {
                machineId: match.machine.machineId,
                machineLabel: match.machine.label,
                decision: 'queued',
                reasonCode: match.req.reasonCode,
                reason: match.req.reasonDetail,
                queuePosition: match.queuePosition,
              },
              suggestedMachines: latestAdmission?.suggestedMachines,
            })
          }
        }
        if (nextAdmission) {
          latestAdmission = nextAdmission
          const holdKey = formatAdmissionHold(nextAdmission)
          if (!json && holdKey !== lastQueuedKey) {
            out.log(`Queued ${id}: ${holdKey}`)
            lastQueuedKey = holdKey
          }
        }
        wasQueued = true
      } else if (
        wasQueued &&
        (local?.phase === 'running' ||
          session?.processStatus === 'running' ||
          session?.processStatus === 'connected' ||
          session?.processStatus === 'starting')
      ) {
        wasQueued = false
        latestAdmission = {
          ...(latestAdmission?.machineId
            ? { machineId: latestAdmission.machineId }
            : {}),
          ...(latestAdmission?.machineLabel
            ? { machineLabel: latestAdmission.machineLabel }
            : {}),
          decision: 'admitted',
          reasonCode: null,
          reason: null,
          ...(latestAdmission?.numbers
            ? { numbers: latestAdmission.numbers }
            : {}),
        }
        if (!json) {
          out.log(
            `Admitted ${id}${latestAdmission.machineLabel ? ` on ${latestAdmission.machineLabel}` : ''}`
          )
        }
      }
      // Advisory only. Prefer current local evidence; an old server pending
      // row must not override a daemon that has already started the worker.
      const serverWorking = session?.processStatus === 'running' || session?.processStatus === 'connected' ||
        !!session?.lastActivityAt || !!session?.runtimeSummary?.lastActivityAt
      const advisory = local ? (local.startupNotice?.phase === 'starting' && serverWorking ? null : local.startupNotice) : session &&
        (session.processStatus === 'pending' || session.processStatus === 'starting') && !serverWorking
        ? workerStartupNotice({
          phase: queued ? 'queued' : 'starting',
          since: parseIsoMs(session.startedAt),
          now: checkNow,
          reasonCode: nextAdmission?.reasonCode,
          detail: nextAdmission?.reason,
          queuePosition: nextAdmission?.queuePosition,
        }) : null
      if (advisory) {
        activeStartup.set(id, advisory)
        const key = JSON.stringify([advisory.phase, advisory.since, advisory.reasonCode, advisory.detail, advisory.queuePosition])
        if (!json && lastStartupText.get(id) !== key) {
          out.log(formatStartupNotice(id, advisory))
          lastStartupText.set(id, key)
        }
      } else activeStartup.delete(id)

      if (!firstObservedAt.has(id)) firstObservedAt.set(id, checkNow)
      const activityMs = latestWorkerActivityMs(
        local,
        session,
        observedActivityAt.get(id),
        firstObservedAt.get(id)!
      )
      if (local !== null || session !== null) {
        observedActivityAt.set(id, activityMs)
      }

      // 3. Worker's account hit its quota limit (daemon, API runtime waiting, or usage ledger).
      if (local?.quotaExhausted && (!sinceNow || local.quotaExhausted.at >= started)) {
        return await print(
          quotaWaitEvent({
            executionId: id,
            parentExecutionId:
              local.parentExecutionId ?? session?.parentId ?? parentId,
            runtimeStatus:
              local.phase === 'exited' || local.phase === 'finalized'
                ? 'exited'
                : 'stalled',
            detail: local.quotaExhausted.detail,
            reportId: session?.report?.id ?? local.reportId ?? null,
          })
        )
      }
      if (
        session?.runtimeSummary?.waiting?.reason === 'quota' ||
        session?.endReason?.reason === 'usage-limit'
      ) {
        return await print(
          quotaWaitEvent({
            executionId: id,
            parentExecutionId: session.parentId ?? parentId,
            runtimeStatus:
              session.processStatus && TERMINAL.has(session.processStatus)
                ? (session.processStatus as DaemonEvent['runtimeStatus'])
                : 'stalled',
            detail:
              session.runtimeSummary?.waiting?.detail ??
              session.endReason?.detail,
            reportId: session.report?.id ?? local?.reportId ?? null,
          })
        )
      }
      if (!queued && (local !== null || session !== null)) {
        const rawHarness =
          local?.harness ?? session?.identity?.harness?.value ?? null
        const harness = rawHarness ? normalizeLaunchHarness(rawHarness) : null
        const model = local?.model ?? session?.identity?.model?.value ?? null
        const runtimeWithAccount = session?.runtime as
          | (NonNullable<AgentSession['runtime']> & {
              accountRef?: string | null
            })
          | null
          | undefined
        const accountRef =
          local?.accountRef ??
          runtimeWithAccount?.accountRef ??
          (typeof runtimeWithAccount?.metadata?.accountRef === 'string'
            ? runtimeWithAccount.metadata.accountRef
            : null)
        if (harness && accountRef) {
          const startedMs =
            local?.startedAt ??
            parseIsoMs(session?.startedAt) ??
            firstObservedAt.get(id)!
          const quotaCheck = await checkAccountQuota({
            harness,
            accountRef,
            model,
            sinceSec: Math.floor(startedMs / 1000),
          }).catch(() => null)
          if (quotaCheck?.exhausted) {
            return await print(
              quotaWaitEvent({
                executionId: id,
                parentExecutionId:
                  session?.parentId ?? local?.parentExecutionId ?? parentId,
                runtimeStatus: 'stalled',
                detail: quotaCheck.detail,
                reportId: session?.report?.id ?? local?.reportId ?? null,
              })
            )
          }
        }
      }

      // 4. Server terminal session (preserving local-process precedence when still alive).
      const remoteEvent = session ? terminalLine(session) : null
      if (remoteEvent) {
        const stillTracked =
          Boolean(executionId && local && local.phase !== 'finalized') &&
          remoteEvent.waitReason !== 'quota-exhausted' &&
          remoteEvent.waitReason !== 'process-gone'
        if (!stillTracked) {
          return await print(remoteEvent)
        }
      }

      // 5. Worker process is gone on this machine (or vanished from daemon status).
      if (daemonProcesses !== null && seenLocalRunning.has(id) && !local) {
        return await print(
          processGoneEvent({
            executionId: id,
            parentExecutionId: session?.parentId ?? parentId,
            detail: 'Worker process is no longer tracked by the local daemon.',
            reportId: session?.report?.id ?? null,
          })
        )
      }
      if (!local && session && !queued) {
        const runtime = session.runtime
        const sameMachine = Boolean(
          runtime &&
            ((localMachineId && runtime.machineId === localMachineId) ||
              (!runtime.machineId &&
                (runtime.provider === 'local' ||
                  runtime.provider === '876-daemon')))
        )
        if (sameMachine && runtime && runtime.provider !== 't3') {
          const runtimeMeta = runtime as typeof runtime & {
            pidStartTime?: string | null
          }
          if (
            typeof runtime.pid === 'number' &&
            Number.isInteger(runtime.pid) &&
            runtime.pid > 0
          ) {
            const pidStartTime =
              typeof runtimeMeta.pidStartTime === 'string'
                ? runtimeMeta.pidStartTime
                : typeof runtime.metadata?.pidStartTime === 'string'
                  ? runtime.metadata.pidStartTime
                  : null
            const alive = await checkAlive(runtime.pid, pidStartTime)
            if (!alive) {
              return await print(
                processGoneEvent({
                  executionId: id,
                  parentExecutionId: session.parentId ?? parentId,
                  detail: `Worker process pid ${runtime.pid} is no longer running.`,
                  reportId: session.report?.id ?? null,
                })
              )
            }
          } else if (
            daemonProcesses !== null &&
            localMachineId &&
            runtime.machineId === localMachineId &&
            (session.processAuthority ?? runtime.authority) === 'projects' &&
            (session.processStatus === 'connected' ||
              session.processStatus === 'running')
          ) {
            return await print(
              processGoneEvent({
                executionId: id,
                parentExecutionId: session.parentId ?? parentId,
                detail:
                  'Worker is not tracked by the local daemon and has no live process.',
                reportId: session.report?.id ?? null,
              })
            )
          }
        }
      }

      // 6. Configurable inactivity period elapsed with no worker activity.
      if (
        inactivityTimeoutMs > 0 &&
        !queued &&
        local?.phase !== 'exited' &&
        (local !== null || session !== null)
      ) {
        const idleMs = Math.max(0, checkNow - activityMs)
        if (idleMs >= inactivityTimeoutMs) {
          return await print(
            inactivityTimeoutEvent({
              executionId: id,
              parentExecutionId:
                session?.parentId ?? local?.parentExecutionId ?? parentId,
              idleMs,
              limitMs: inactivityTimeoutMs,
              reportId: session?.report?.id ?? local?.reportId ?? null,
            })
          )
        }
      }

      if (local && local.phase === 'running') {
        seenLocalRunning.add(id)
      }
    }

    if (daemonError) {
      const waitLeft = timeoutMs - (now() - started)
      if (waitLeft > 0)
        await sleep(Math.min(Math.min(1000, checkStep), waitLeft))
    }
  } while (now() - started < timeoutMs)
  // A single execution that timed out is still running; for a parent, count its children.
  const running = executionId
    ? 1
    : (await childrenOf(client, api, parentId!)).filter(
        (child) => !TERMINAL.has(child.status)
      ).length
  await printTimeout(now() - started, running)
  return 2
}

/** Stream new terminal events, visible stalls and local headroom without consuming wait's cursor. */
export async function commandWatch(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[],
  deps: WaitDeps = {}
): Promise<number> {
  const parentId = await currentExecution(env, args)
  const timeout = flag(args, '--timeout')
  const timeoutMs = timeout === undefined ? Infinity : Number(timeout)
  if (!parentId || (timeout !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs < 0))) {
    out.log('Usage: eight76 watch --parent <executionId> [--timeout <ms>] [--json]')
    return 2
  }
  const inactivity = resolveInactivityTimeoutMs(args, deps)
  if (!inactivity.ok) {
    out.log(inactivity.error)
    return 2
  }
  const client = deps.client ?? clientFor(env)
  const api = deps.api !== undefined ? deps.api : await resolveDaemonApi(env.homeDir)
  const now = deps.now ?? Date.now
  const started = now()
  const remoteCutoff = Math.floor(started / 1000) * 1000
  const observed = new Map<string, number>()
  const stalled = new Set<string>()
  const ended = new Set<string>()
  let after = 0
  let previousHeadroom: string | undefined
  const json = args.includes('--json')
  function emit(event: DaemonEvent) {
    if (json) out.log(JSON.stringify({ kind: 'worker', ...event }))
    else out.log(formatWaitLine(event))
  }
  do {
    const slice = Math.min(deps.pollMs ?? API_POLL_MS, Math.max(0, timeoutMs - (now() - started)))
    const status = await client.call('status', {}, 1500).catch(() => null)
    if (status?.headroom) {
      const line = formatHeadroom(status.headroom)
      if (line !== previousHeadroom) {
        previousHeadroom = line
        out.log(json ? JSON.stringify({ kind: 'headroom', headroom: status.headroom }) : line)
      }
    }
    const eventResult = await client.call('events.next', {
      parentExecutionId: parentId, after, sinceMs: started, timeoutMs: slice, consume: false,
    }, slice + 2000).catch(() => null)
    const event = eventResult?.event
    if (event) {
      after = event.seq
      if (event.executionId && !ended.has(event.executionId)) {
        ended.add(event.executionId)
        emit(event)
      }
    }
    const sessions = (await api?.wholeSession(parentId).catch(() => null))?.children ?? []
    const localByExec = indexLocalProcesses(status?.processes ?? null)
    const ids = new Set([
      ...sessions.map((session) => session.id),
      ...[...localByExec.values()].filter((proc) => proc.parentExecutionId === parentId)
        .map((proc) => proc.executionId).filter((id): id is string => Boolean(id)),
    ])
    for (const id of ids) {
      if (ended.has(id)) continue
      const session = sessions.find((child) => child.id === id) ?? null
      const local = localByExec.get(id) ?? null
      if (session) {
        const terminal = terminalLine(session) ?? finalReportEvent(session)
        if (terminal) {
          const eventAt = Math.max(parseIsoMs(session.endedAt) ?? 0, parseIsoMs(session.report?.submittedAt) ?? 0)
          if (observed.has(id) || eventAt >= remoteCutoff) {
            ended.add(id)
            emit(terminal)
          }
          continue
        }
      }
      if (local?.phase === 'queued' || local?.phase === 'exited' || local?.phase === 'finalized' || session?.processStatus === 'pending') continue
      const idleMs = Math.max(0, now() - latestWorkerActivityMs(local, session, undefined, observed.get(id) ?? started))
      if (!observed.has(id)) observed.set(id, started)
      if (inactivity.ms > 0 && idleMs >= inactivity.ms && !stalled.has(id)) {
        stalled.add(id)
        emit(inactivityTimeoutEvent({ executionId: id, parentExecutionId: parentId, idleMs, limitMs: inactivity.ms, reportId: session?.report?.id ?? null }))
      } else if (idleMs < inactivity.ms) stalled.delete(id)
    }
    if (!eventResult && slice > 0) await sleep(Math.min(slice, 1000))
  } while (now() - started < timeoutMs)
  return 0
}

async function childrenOf(
  client: DaemonClient,
  api: DaemonApi | null,
  parentId: string
) {
  const local = await client
    .call('children', { parentExecutionId: parentId })
    .then((result) => result.children)
    .catch(() => [] as DaemonProcessSummary[])
  // Only this session's own workers: a session sharing the Run with others
  // (the no-Issue bucket) never lists their children as its own.
  const remote = (
    (await api?.wholeSession(parentId))?.children ?? []
  ).filter((child) => child.parentId === undefined || child.parentId === parentId)
  const known = new Set(remote.map((child) => child.id))
  const localById = indexLocalProcesses(local)
  return [
    ...remote.map((child) => {
      const notice = localById.get(child.id)?.startupNotice
      return { ...childStatusOf(child), ...(notice ? { startupNotice: notice } : {}) }
    }),
    ...local
      .filter((child) => child.executionId && !known.has(child.executionId))
      .map((child) => ({
        executionId: child.executionId!,
        taskId: null,
        status:
          child.phase === 'running' && child.unobserved
            ? 'running (unobserved)'
            : (child.runtimeStatus ?? child.phase),
        route: null,
        briefKey: null,
        startedAt: child.startedAt,
        summary: null,
        report: child.reportId
          ? { id: child.reportId, status: 'unknown', synthetic: false }
          : null,
        endReason: child.endReason,
        ...(child.startupNotice ? { startupNotice: child.startupNotice } : {}),
        pendingQuestion: false,
      })),
  ]
}

export async function commandChildren(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[]
): Promise<number> {
  const parentId = await currentExecution(env, args)
  if (!parentId) {
    out.log('No current session: pass --parent <executionId>.')
    return 2
  }
  const children = await childrenOf(
    clientFor(env),
    await resolveDaemonApi(env.homeDir),
    parentId
  )
  if (args.includes('--json')) out.log(JSON.stringify(children))
  else
    for (const child of children)
      for (const line of formatChildLines(child, Date.now())) out.log(line)
  return 0
}

export async function commandCancel(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[],
  deps: { api?: DaemonApi | null } = {}
): Promise<number> {
  const executionId = args.find((arg) => !arg.startsWith('--'))
  if (!executionId) {
    out.log('Usage: eight76 cancel <executionId> [--reason <text>]')
    return 2
  }
  const reason = flag(args, '--reason')
  let daemonCancelled = false
  try {
    daemonCancelled = (
      await clientFor(env).call(
        'cancel',
        { executionId, reason },
        CANCEL_TIMEOUT_MS
      )
    ).cancelled
  } catch {
    // No daemon is running, or it did not answer: fall through to the server.
  }
  if (daemonCancelled) {
    out.log(`cancelling ${executionId}`)
    return 0
  }
  // Not running on this machine: cancel it on the server (which cancels pending
  // commands and signals any remote owning daemon).
  try {
    const api =
      deps.api !== undefined ? deps.api : await resolveDaemonApi(env.homeDir)
    if (api?.cancelExecution) {
      const remote = await api.cancelExecution(executionId, reason)
      if (remote === null) {
        out.log(`${executionId} is not running`)
        return 1
      }
      if (remote !== false) {
        if (remote.alreadyEnded) {
          out.log(
            remote.cancelledCommands > 0
              ? `${executionId} is already ended (cancelled ${remote.cancelledCommands} pending command${remote.cancelledCommands === 1 ? '' : 's'})`
              : `${executionId} is not running`
          )
          return remote.cancelledCommands > 0 ? 0 : 1
        }
        if (remote.action === 'cancelled_and_signaled' && remote.cancelCommand) {
          const target =
            remote.cancelCommand.machineLabel ??
            remote.ownerMachineId ??
            remote.cancelCommand.machineId
          out.log(
            `cancelled ${executionId} on the server and sent cancel command ${remote.cancelCommand.id} to ${target}`
          )
          return 0
        }
        if (remote.action === 'cancelled_pending') {
          out.log(
            `cancelled ${executionId} on the server (cancelled ${remote.cancelledCommands} pending command${remote.cancelledCommands === 1 ? '' : 's'})`
          )
          return 0
        }
        out.log(`ended ${executionId} on the server (no daemon owns it)`)
        return 0
      }
    }
    const ended = await api?.endUnowned?.(
      executionId,
      reason ?? 'Cancelled with no owning daemon.'
    )
    if (ended) {
      out.log(`ended ${executionId} on the server (no daemon owns it)`)
      return 0
    }
    out.log(
      ended === null
        ? `${executionId} is not running`
        : `${executionId} is not running here, and the server did not end it.`
    )
    return 1
  } catch {
    out.log(`${executionId} is not running, and the server could not be reached.`)
    return 1
  }
}
