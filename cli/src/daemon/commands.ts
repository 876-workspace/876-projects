import { rm } from 'node:fs/promises'

import {
  createDaemonClient,
  daemonPaths,
  ensureDaemon,
  formatChildLines,
  childStatusOf,
  formatWaitLine,
  formatWaitTimeout,
  type DaemonClient,
  type DaemonEvent,
  type DaemonProcessSummary,
} from '@876/projects/agent-daemon'
import { resolveAncestorEntry } from '@876/projects/agent-lineage'
import { readOfflineExecution } from './offline-executions.js'
import { OFFLINE_EXECUTION_ENV } from './child-env.js'
import type { AgentSession, QuotaCheckIn } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { agentRuntimeProvenance } from '../version.js'
import { resolveDaemonApi, type DaemonApi } from './api.js'
import { daemonEntryOf } from './hook.js'
import { runDaemon } from './index.js'
import {
  formatRefreshRecord,
  readRefreshRecord,
} from './local-tools-refresh.js'
import { readLock, type LockRecord } from './lock.js'
import { installService, uninstallService } from './service.js'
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
      const daemon = await runDaemon({
        homeDir: env.homeDir,
        env: process.env,
        version: agentRuntimeProvenance().version,
      })
      if (!daemon) return 0
      for (const signal of ['SIGINT', 'SIGTERM'] as const)
        process.once(signal, () => void daemon.stop())
      await daemon.stopped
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
        if (json)
          out.log(
            JSON.stringify({ running: true, ...ping, ...status, localTools })
          )
        else {
          out.log(`daemon running, pid ${ping.pid}, version ${ping.version}`)
          out.log(
            `${status.processes.length} processes, outbox ${status.outboxDepth}, ${status.memoryRssMb} MB`
          )
          if (status.lastApiError)
            out.log(`last API error: ${status.lastApiError}`)
          out.log(`local tools refresh: ${formatRefreshRecord(localTools)}`)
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

/** The execution of the current session: flag, parent/execution env, then pid registry. */
export async function resolveCallingExecutionId(
  homeDir: string,
  explicitParent?: string
): Promise<string | null> {
  return (
    explicitParent?.trim() ||
    process.env.PROJECTS_PARENT_EXECUTION_ID?.trim() ||
    process.env.PROJECTS_EXECUTION_ID?.trim() ||
    (
      await readOfflineExecution(
        homeDir,
        process.env[OFFLINE_EXECUTION_ENV] ?? ''
      ).catch(() => null)
    )?.executionId ||
    (await resolveAncestorEntry(homeDir))?.executionId ||
    null
  )
}

/** The execution of the current session: environment, then pid registry. */
async function currentExecution(env: HostEnvironment, args: string[]) {
  return resolveCallingExecutionId(env.homeDir, flag(args, '--parent'))
}

const terminalLine = (session: AgentSession): DaemonEvent | null => {
  const status = session.processStatus ?? (session.endedAt ? 'exited' : null)
  return status && TERMINAL.has(status)
    ? {
        seq: 0,
        executionId: session.id,
        parentExecutionId: session.parentId,
        runtimeStatus: status as DaemonEvent['runtimeStatus'],
        endReason:
          (session.endReason?.reason as DaemonEvent['endReason']) ?? null,
        ...(session.endReason?.detail ? { endDetail: session.endReason.detail } : {}),
        reportId: session.report?.id ?? null,
      }
    : null
}

async function apiTerminal(
  api: DaemonApi | null,
  executionId: string | null,
  parentId: string | null
): Promise<DaemonEvent | null> {
  const sessions = executionId
    ? [await api?.session(executionId)]
    : ((await (parentId ? api?.session(parentId) : null))?.children ?? [])
  for (const session of sessions) {
    const event = session ? terminalLine(session) : null
    if (event) return event
  }
  return null
}

export async function commandWait(
  env: HostEnvironment,
  out: DaemonOutput,
  args: string[],
  delegation?: { readQuota: () => Promise<QuotaCheckIn>; warnings: string[] }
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
  const timeoutMs = Number(flag(args, '--timeout') ?? DEFAULT_WAIT_MS)
  const client = clientFor(env)
  const api = await resolveDaemonApi(env.homeDir)
  const started = Date.now()
  const print = async (event: DaemonEvent) => {
    const quota = await delegation?.readQuota()
    if (json) {
      out.log(JSON.stringify({ ...event, ...(quota ? { quota } : {}),
        ...(delegation?.warnings.length ? { warnings: delegation.warnings } : {}) }))
    } else {
      out.log(formatWaitLine(event))
      if (quota) out.log(quota.text)
    }
  }
  while (Date.now() - started < timeoutMs) {
    const slice = Math.min(API_POLL_MS, timeoutMs - (Date.now() - started))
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
      .catch(async () => {
        await sleep(slice)
        return null
      })
    const found =
      event ?? (await apiTerminal(api, executionId ?? null, parentId))
    if (found) {
      await print(found)
      return 0
    }
  }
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
  const remote = (await api?.session(parentId))?.children ?? []
  const known = new Set(remote.map((child) => child.id))
  return [
    ...remote.map(childStatusOf),
    ...local
      .filter((child) => child.executionId && !known.has(child.executionId))
      .map((child) => ({
        taskId: child.executionId!,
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
  args: string[]
): Promise<number> {
  const executionId = args.find((arg) => !arg.startsWith('--'))
  if (!executionId) {
    out.log('Usage: eight76 cancel <executionId> [--reason <text>]')
    return 2
  }
  try {
    const { cancelled } = await clientFor(env).call('cancel', {
      executionId,
      reason: flag(args, '--reason'),
    })
    out.log(
      cancelled ? `cancelling ${executionId}` : `${executionId} is not running`
    )
    return cancelled ? 0 : 1
  } catch {
    out.log('The daemon is not running, so nothing can be cancelled.')
    return 1
  }
}
