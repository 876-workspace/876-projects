import { spawn } from 'node:child_process'
import { closeSync, openSync } from 'node:fs'
import { mkdir, open, readdir, readFile, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import {
  detectScopeSupport,
  scopedUnitCommand,
  type ScopeSupport,
} from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import { buildChildEnv } from './child-env.js'

export { detectScopeSupport, type ScopeSupport }

export const RUN_LOGS_KEPT = 20
export const KILL_GRACE_MS = 10_000
/** Managed workers are the kernel's first choice under memory pressure. */
export const WORKER_OOM_SCORE_ADJ = 500
/** Enough output for the terminal event of a JSON-streaming harness. */
const LOG_TAIL_BYTES = 16_000

// Node cannot spawn .cmd or .bat files directly. Use cross-spawn's Windows
// argument escaping for those shims without enabling shell mode for prompts.
export const spawnHarnessProcess: typeof spawn =
  process.platform === 'win32'
    ? createRequire(import.meta.url)('cross-spawn')
    : spawn

/** Set priority before exec so every descendant inherits the worker score. */
export function managedCommand(command: string[], platform = process.platform) {
  return platform === 'linux'
    ? [
        '/bin/sh',
        '-c',
        `echo ${WORKER_OOM_SCORE_ADJ} > /proc/self/oom_score_adj || exit 75; exec "$@"`,
        'eight76-job',
        ...command,
      ]
    : command
}

export function managedCommandWithExitFile(
  command: string[],
  exitFile: string,
  platform = process.platform
) {
  return platform === 'linux'
    ? [
        '/bin/sh',
        '-c',
        `echo ${WORKER_OOM_SCORE_ADJ} > /proc/self/oom_score_adj || exit 75; exit_file=$1; shift; "$@"; code=$?; printf '%s\n' "$code" > "$exit_file.tmp" && mv -f "$exit_file.tmp" "$exit_file"; exit "$code"`,
        'eight76-job',
        exitFile,
        ...command,
      ]
    : command
}

/** The systemd scope a managed worker runs in, named after its execution. */
export const workerScopeUnit = (unit: string) =>
  `eight76-worker-${unit}`.replace(/[^A-Za-z0-9_.-]/g, '-')

/**
 * Runs a worker in its own systemd scope, outside the daemon's cgroup, so a
 * daemon crash or restart leaves the worker running. `OOMPolicy=continue`
 * keeps the worker alive when the kernel kills one of its builds (systemd's
 * default stops the whole scope); `memoryMaxMb` caps the scope's memory.
 */
export function scopedWorkerCommand(
  command: string[],
  unit: string,
  support: ScopeSupport = detectScopeSupport(),
  limits: { memoryMaxMb?: number | null } = {}
): string[] {
  return scopedUnitCommand(command, workerScopeUnit(unit), support, {
    OOMPolicy: 'continue',
    ...(limits.memoryMaxMb && limits.memoryMaxMb > 0
      ? { MemoryMax: `${Math.floor(limits.memoryMaxMb)}M` }
      : {}),
  })
}

export const runLogPath = (runsDir: string, executionId: string) =>
  join(runsDir, `${executionId}.log`)
export const runExitPath = (runsDir: string, executionId: string) =>
  join(runsDir, `${executionId}.exit`)

export type Spawned = {
  pid: number
  startTime: string | null
  /** Resolves with the status the daemon read as the process's parent. */
  exited: Promise<{ code: number | null; signal: string | null }>
}

/** Starts a worker in its own process group with output going to its run log. */
export async function spawnManaged(input: {
  command: string[]
  cwd: string
  env: Record<string, string>
  logFile: string
  exitFile?: string
  unref?: boolean
  inheritEnv?: false
  /** Names the worker's systemd scope; without it the worker stays in the daemon's cgroup. */
  scope?: { unit: string; support?: ScopeSupport; memoryMaxMb?: number | null }
}): Promise<Spawned> {
  const wrapped = input.exitFile
    ? managedCommandWithExitFile(input.command, input.exitFile)
    : managedCommand(input.command)
  const [file, ...args] = input.scope
    ? scopedWorkerCommand(wrapped, input.scope.unit, input.scope.support, {
        memoryMaxMb: input.scope.memoryMaxMb ?? null,
      })
    : wrapped
  const { env } = buildChildEnv(
    input.inheritEnv === false ? {} : process.env,
    input.env
  )
  const log = openSync(input.logFile, 'a', 0o600)
  try {
    const child = spawnHarnessProcess(file!, args, {
      cwd: input.cwd,
      env,
      detached: true,
      stdio: ['ignore', log, log],
    })
    const exited = new Promise<{ code: number | null; signal: string | null }>(
      (resolve) => {
        child.once('error', () => resolve({ code: null, signal: null }))
        child.once('exit', (code, signal) => resolve({ code, signal }))
      }
    )
    const pid = await new Promise<number>((resolve, reject) => {
      child.once('spawn', () => resolve(child.pid!))
      child.once('error', reject)
    })
    if (input.unref) child.unref()
    return { pid, startTime: await processStartTime(pid), exited }
  } finally {
    closeSync(log)
  }
}

function signalGroup(pid: number, signal: NodeJS.Signals) {
  try {
    process.kill(-pid, signal)
  } catch {
    try {
      process.kill(pid, signal)
    } catch {
      /* Already gone. */
    }
  }
}

/** SIGTERM to the process group, SIGKILL after the grace period. */
export function terminateGroup(pid: number, graceMs = KILL_GRACE_MS) {
  signalGroup(pid, 'SIGTERM')
  const timer = setTimeout(() => signalGroup(pid, 'SIGKILL'), graceMs)
  timer.unref()
  return () => clearTimeout(timer)
}

/** Exclusive work must keep its lease until any surviving children also exit. */
export async function settleManagedGroup(pid: number, graceMs = KILL_GRACE_MS) {
  if (process.platform === 'win32') return
  const alive = async () => {
    try {
      process.kill(-pid, 0)
    } catch {
      return false
    }
    if (process.platform !== 'linux') return true
    // A zombie cannot perform work and must be reaped by its own parent.
    for (const name of await readdir('/proc')) {
      if (!/^\d+$/.test(name)) continue
      try {
        const stat = await readFile(`/proc/${name}/stat`, 'utf8')
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(/\s+/)
        if (Number(fields[2]) === pid && fields[0] !== 'Z') return true
      } catch {
        /* Exited during the scan. */
      }
    }
    return false
  }
  if (!(await alive())) return
  signalGroup(pid, 'SIGTERM')
  const deadline = Date.now() + graceMs
  while (await alive()) {
    if (Date.now() >= deadline) signalGroup(pid, 'SIGKILL')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

/** The last bytes of a run log; empty when it is missing. */
export async function readLogTail(file: string): Promise<string> {
  try {
    const handle = await open(file, 'r')
    try {
      const { size } = await handle.stat()
      const bytes = Math.min(LOG_TAIL_BYTES, size)
      const start = size - bytes
      const buffer = Buffer.alloc(bytes)
      const { bytesRead } = await handle.read(buffer, 0, bytes, start)
      let tail = buffer.subarray(0, bytesRead)
      // A partial leading line may have lost its credential/error prefix.
      // Keep only complete lines after that boundary rather than uploading it.
      if (start > 0) {
        const newline = tail.indexOf(10)
        if (newline === -1) return ''
        tail = tail.subarray(newline + 1)
      }
      return tail.toString('utf8')
    } finally {
      await handle.close()
    }
  } catch {
    return ''
  }
}

/** Keeps the newest run logs and removes the rest; returns the removed file names. */
export async function pruneRunLogs(runsDir: string, keep = RUN_LOGS_KEPT) {
  await mkdir(runsDir, { recursive: true, mode: 0o700 })
  const logs = await Promise.all(
    (await readdir(runsDir))
      .filter((name) => name.endsWith('.log'))
      .map(async (name) => ({
        name,
        mtime: (await stat(join(runsDir, name))).mtimeMs,
      }))
  )
  const removed = logs.sort((a, b) => b.mtime - a.mtime).slice(keep)
  for (const log of removed) await rm(join(runsDir, log.name), { force: true })
  return removed.map((log) => log.name)
}
