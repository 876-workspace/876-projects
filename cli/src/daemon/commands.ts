import { existsSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { cpus, totalmem } from 'node:os'

import {
  createDaemonClient,
  daemonPaths,
  dropSessionEnv,
  ensureDaemon,
  formatChildLines,
  childStatusOf,
  formatWaitLine,
  formatHeadroom,
  formatWaitTimeout,
  type DaemonClient,
  type DaemonEvent,
  type DaemonProcessSummary,
} from '@876/projects/agent-daemon'
import {
  findLiveSessionByNativeRef,
  PARENT_SESSION_ENV,
  parseParentSession,
  resolveAncestorEntry,
  resolveParentSessionExecution,
} from '@876/projects/agent-lineage'
import { readOfflineExecution } from './offline-executions.js'
import { OFFLINE_EXECUTION_ENV } from './child-env.js'
import type { AgentSession, QuotaCheckIn } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { agentRuntimeProvenance } from '../version.js'
import { resolveDaemonApi, type DaemonApi } from './api.js'
import { daemonEntryOf } from './hook.js'
import { runDaemon } from './index.js'
import { localToolsRepo, readRefreshRecord } from './local-tools-refresh.js'
import {
  describeToolsStatus,
  formatToolsStatus,
  readInstalledTools,
} from './tools-status.js'
import { readLock, type LockRecord } from './lock.js'
import { defaultWorkerCap, defaultWorkerMemoryMaxMb } from './queue.js'
import { guardScriptBeside } from './guard-bin.js'
import {
  execRunner,
  installService,
  SYSTEMD_UNIT,
  systemdUnitPath,
  uninstallService,
} from './service.js'
import { isProcessAlive } from './watcher.js'

export interface DaemonOutput {
  log(message: string): void
}

const flag = (args: string[], name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const DEFAULT_WAIT_MS = 30 * 60_000
const API_POLL_MS = 5000
const TERMINAL = new Set(['exited', 'lost', 'startup_failed', 'cancelled'])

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

export async function commandDaemon(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[]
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
        maxWorkers: defaultWorkerCap(totalmem() / 1024 / 1024, cpus().length),
        workerMemoryMaxMb: defaultWorkerMemoryMaxMb(totalmem() / 1024 / 1024),
        ...(guardScript ? { guardScript } : {}),
      })
      if (!daemon) return 0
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
    case 'start': {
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
      // Prefer starting via the installed systemd user service when available
      // so the daemon runs inside systemd --user instead of the caller's session.
      if (
        process.platform === 'linux' &&
        !process.env.PROJECTS_DAEMON_DIR &&
        existsSync(systemdUnitPath(env.homeDir))
      ) {
        const startedService = await execRunner('systemctl', [
          '--user',
          'start',
          SYSTEMD_UNIT,
        ]).then(
          () => true,
          () => false
        )
        if (startedService) {
          const deadline = Date.now() + 2000
          while (Date.now() < deadline) {
            const ping = await clientFor(env)
              .call('ping', {}, 500)
              .catch(() => null)
            if (ping) {
              out.log(`daemon running, pid ${ping.pid}`)
              return 0
            }
            await sleep(100)
          }
        }
      }
      const client = await ensureDaemon({
        homeDir: env.homeDir,
        daemonEntry,
        env: process.env,
      })
      const ping = await client?.call('ping', {}).catch(() => null)
      if (!ping) {
        out.log('The daemon is not running and could not be started.')
        return 1
      }
      out.log(`daemon running, pid ${ping.pid}`)
      return 0
    }
    case 'stop': {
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
        await rm(paths.socket, { force: true })
        if (!holder || holder.pid !== process.pid)
          await rm(paths.lock, { force: true })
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
      await rm(paths.socket, { force: true })
      if (!holder || holder.pid !== process.pid) {
        await rm(paths.lock, { force: true })
      }
      out.log(
        signalSent && externalPid
          ? `daemon stopped (${signalSent}, pid ${externalPid.pid})`
          : 'daemon stopping'
      )
      return 0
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
          for (const line of formatToolsStatus(toolsStatus)) out.log(line)
          for (const proc of status.processes) {
            const state =
              proc.phase === 'running' && proc.unobserved
                ? 'running (unobserved)'
                : proc.phase
            out.log(
              `  ${proc.executionId ?? proc.nativeRef ?? proc.pid} ${proc.managed ? 'managed' : 'observed'} ${state}`
            )
          }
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
      out.log('Usage: eight76 daemon <run|start|stop|status|install|uninstall>')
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
      session.outcome === 'cancelled' ||
      session.endReason?.reason === 'canceled'
        ? 'cancelled'
        : 'exited'
  }
  return status && TERMINAL.has(status)
    ? {
        seq: 0,
        executionId: session.id,
        parentExecutionId: session.parentId,
        runtimeStatus: status as DaemonEvent['runtimeStatus'],
        endReason:
          (session.endReason?.reason as DaemonEvent['endReason']) ?? null,
        ...(session.endReason?.detail
          ? { endDetail: session.endReason.detail }
          : {}),
        reportId: session.report?.id ?? null,
      }
    : null
}

async function apiTerminal(
  api: DaemonApi | null,
  executionId: string | null,
  parentId: string | null,
  excludeIds?: ReadonlySet<string>
): Promise<DaemonEvent | null> {
  const sessions = executionId
    ? [await api?.session(executionId).catch(() => null)]
    : ((await (parentId ? api?.session(parentId).catch(() => null) : null))
        ?.children ?? [])
  for (const session of sessions) {
    if (!session) continue
    if (excludeIds?.has(session.id)) continue
    const event = terminalLine(session)
    if (event) return event
  }
  return null
}

export type WaitDeps = {
  client?: DaemonClient
  api?: DaemonApi | null
  pollMs?: number
  readQuota?: () => Promise<QuotaCheckIn>
  warnings?: string[]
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
      !['--timeout', '--parent'].includes(args[index - 1] ?? '')
  )
  const any = args.includes('--any')
  const json = args.includes('--json')
  if (!executionId && !any) {
    out.log(
      'Usage: eight76 wait <executionId> | --any [--timeout <ms>] [--json]'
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
  const pollMs = deps.pollMs ?? API_POLL_MS
  const client = deps.client ?? clientFor(env)
  const api =
    deps.api !== undefined ? deps.api : await resolveDaemonApi(env.homeDir)
  const started = Date.now()
  const print = async (event: DaemonEvent) => {
    const quota = await deps.readQuota?.()
    if (json) {
      out.log(
        JSON.stringify({
          ...event,
          ...(quota ? { quota } : {}),
          ...(deps.warnings?.length ? { warnings: deps.warnings } : {}),
        })
      )
    } else {
      out.log(formatWaitLine(event))
      if (quota) out.log(quota.text)
    }
  }

  // For --any, first return any unconsumed daemon event immediately, then record
  // children already terminal on the API so earlier finished children never
  // satisfy subsequent --any waits while another child is still running.
  const baselineApiTerminal = new Set<string>()
  if (!executionId && parentId) {
    const immediate = await client
      .call('events.next', { timeoutMs: 0, parentExecutionId: parentId }, 2000)
      .then((result) => result.event)
      .catch(() => null)
    if (immediate) {
      await print(immediate)
      return 0
    }
    const parentSession = await (api
      ? api.session(parentId).catch(() => null)
      : Promise.resolve(null))
    const initialChildren = parentSession?.children ?? []
    for (const child of initialChildren) {
      if (terminalLine(child)) baselineApiTerminal.add(child.id)
    }
    const hasLiveApiChild = initialChildren.some(
      (child) => !baselineApiTerminal.has(child.id)
    )
    // Only exit early when the server confirmed zero live children (not on a transient API outage)
    // and the local daemon also succeeded and confirmed zero live local children.
    if (parentSession !== null && !hasLiveApiChild) {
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
        out.log(formatWaitTimeout(Date.now() - started, 0))
        return 2
      }
    }
  }

  do {
    const remaining = Math.max(0, timeoutMs - (Date.now() - started))
    const slice = Math.min(pollMs, remaining)
    let daemonError = false
    const event = await client
      .call(
        'events.next',
        {
          timeoutMs: slice,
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
      await print(event)
      return 0
    }
    const remoteEvent = await apiTerminal(
      api,
      executionId ?? null,
      parentId,
      executionId ? undefined : baselineApiTerminal
    )
    if (remoteEvent) {
      // A session can end on the server before its local worker exits.
      const stillTracked =
        executionId &&
        (await client
          .call('status', {}, 1500)
          .then(({ processes }) =>
            processes.some(
              (process) =>
                process.executionId === executionId && process.phase !== 'finalized'
            )
          )
          .catch(() => false))
      if (!stillTracked) {
        await print(remoteEvent)
        return 0
      }
    }
    if (daemonError) {
      const waitLeft = timeoutMs - (Date.now() - started)
      if (waitLeft > 0) await sleep(Math.min(Math.min(1000, pollMs), waitLeft))
    }
  } while (Date.now() - started < timeoutMs)
  // A single execution that timed out is still running; for a parent, count its children.
  const running = executionId
    ? 1
    : (await childrenOf(client, api, parentId!)).filter(
        (child) => !TERMINAL.has(child.status)
      ).length
  out.log(formatWaitTimeout(Date.now() - started, running))
  return 2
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
    (await api?.session(parentId))?.children ?? []
  ).filter((child) => child.parentId === undefined || child.parentId === parentId)
  const known = new Set(remote.map((child) => child.id))
  return [
    ...remote.map(childStatusOf),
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
      await clientFor(env).call('cancel', { executionId, reason })
    ).cancelled
  } catch {
    // No daemon is running, or it did not answer: fall through to the server.
  }
  if (daemonCancelled) {
    out.log(`cancelling ${executionId}`)
    return 0
  }
  // No daemon owns this execution, so nothing local can stop it. End it on the
  // server so it stops counting as running in the live view.
  try {
    const api =
      deps.api !== undefined ? deps.api : await resolveDaemonApi(env.homeDir)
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
