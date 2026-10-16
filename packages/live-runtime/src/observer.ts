import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readProcessBirth, type HarnessProcess } from './attach'

export type ObserverRecipe = {
  command: string
  args: string[]
  env: Record<string, string | undefined>
  inheritEnv?: boolean
  /** Pidfile so a restarted broker finds (and replaces) orphans. */
  pidFile?: string
}

export type ObserverEvents = {
  onExit?: (code: number | null, signal: string | null) => void
}

/**
 * Supervises one observer child process. The supervisor owns lifecycle only:
 * restart policy and budgets live in the broker, which sees admission truth.
 */
export class ObserverSupervisor {
  private child: ChildProcess | null = null
  private stopped = false
  private startedAt = 0

  constructor(
    private readonly recipe: ObserverRecipe,
    private readonly events: ObserverEvents = {}
  ) {}

  isAlive(): boolean {
    return (
      this.child !== null &&
      this.child.exitCode === null &&
      this.child.signalCode === null
    )
  }

  uptimeMs(now: number = Date.now()): number {
    if (!this.child || !this.isAlive()) return 0
    return Math.max(0, now - this.startedAt)
  }

  start(): boolean {
    if (this.stopped || this.isAlive()) return this.isAlive()
    try {
      this.child = spawn(this.recipe.command, this.recipe.args, {
        env: this.recipe.inheritEnv
          ? { ...process.env, ...this.recipe.env }
          : this.recipe.env,
        stdio: 'ignore',
        detached: process.platform !== 'win32',
      })
    } catch {
      this.child = null
      return false
    }
    this.startedAt = Date.now()
    if (this.child && typeof this.child.unref === 'function') this.child.unref()
    if (this.recipe.pidFile && this.child.pid !== undefined) {
      const pidFile = this.recipe.pidFile
      const pid = this.child.pid
      void (async () => {
        try {
          await mkdir(dirname(pidFile), { recursive: true })
          const birth = await readProcessBirth(pid)
          const bootId = await readFile(
            '/proc/sys/kernel/random/boot_id',
            'utf8'
          ).catch(() => null)
          if (birth && bootId)
            await writeFile(
              pidFile,
              JSON.stringify({
                pid,
                startedAt: birth.startedAt,
                bootId: bootId.trim(),
              })
            )
        } catch {
          // Supervision continues; the pidfile is best-effort.
        }
      })()
    }
    this.child?.once('exit', (code, signal) => {
      this.child = null
      if (this.recipe.pidFile) void rm(this.recipe.pidFile, { force: true })
      this.events.onExit?.(code, signal)
    })
    this.child?.once('error', () => {
      // Exit follows; the broker decides whether to restart.
    })
    return true
  }

  stop(): void {
    this.stopped = true
    const child = this.child
    this.child = null
    if (this.recipe.pidFile) void rm(this.recipe.pidFile, { force: true })
    if (!child) return
    try {
      if (child.pid !== undefined && process.platform !== 'win32') {
        // Detached group: kill the whole tree the observer may have grown.
        process.kill(-child.pid, 'SIGTERM')
      } else {
        child.kill('SIGTERM')
      }
    } catch {
      try {
        child.kill('SIGKILL')
      } catch {
        // Already gone.
      }
    }
  }
}

/** Kill orphaned observers from a previous broker incarnation. */
export async function sweepStaleObservers(pidDir: string): Promise<string[]> {
  let entries: string[]
  try {
    entries = await readdir(pidDir)
  } catch {
    return []
  }
  const swept: string[] = []
  for (const entry of entries) {
    if (!entry.endsWith('.pid')) continue
    const path = join(pidDir, entry)
    try {
      const entryData: unknown = JSON.parse(await readFile(path, 'utf8'))
      const identity =
        typeof entryData === 'object' && entryData !== null ? entryData : null
      const pid = identity && 'pid' in identity ? identity.pid : null
      const startedAt =
        identity && 'startedAt' in identity ? identity.startedAt : null
      const bootId = identity && 'bootId' in identity ? identity.bootId : null
      const currentBootId = await readFile(
        '/proc/sys/kernel/random/boot_id',
        'utf8'
      ).catch(() => null)
      if (
        typeof pid === 'number' &&
        Number.isSafeInteger(pid) &&
        pid > 1 &&
        typeof startedAt === 'string' &&
        typeof bootId === 'string' &&
        currentBootId?.trim() === bootId &&
        (await readProcessBirth(pid))?.startedAt === startedAt
      ) {
        try {
          process.kill(pid, 'SIGTERM')
          swept.push(entry)
        } catch {
          // Not running; fall through to unlink.
        }
      }
    } catch {
      // Invalid or legacy pidfiles cannot authorize killing a process.
    }
    await rm(path, { force: true }).catch(() => {})
  }
  return swept
}

/**
 * The broker's self-observe recipe, Linux only: process birth comes from
 * /proc, which other platforms lack. Elsewhere the broker falls back to
 * transcript observers plus server-side gating instead of bricking guarded
 * sessions with an observer it can never supervise.
 */
export function resolveProcessObserverCommand(
  platform: NodeJS.Platform,
  execPath: string,
  scriptPath: string | undefined
): string[] | null {
  if (platform !== 'linux' || !scriptPath) return null
  return [execPath, scriptPath, 'observe']
}

/** Process evidence is tied to the birth observed during hook ancestry. */
export async function observeHarnessProcess(
  host: HarnessProcess,
  signal: AbortSignal,
  sendHeartbeat: (processAlive: boolean) => Promise<void>,
  intervalMs = 5000
): Promise<void> {
  if (process.platform !== 'linux')
    throw new Error('process-observer-unsupported')
  for (;;) {
    if (signal.aborted) return
    const birth = await readProcessBirth(host.pid)
    const alive =
      birth?.startedAt === host.startedAt && birth.comm === host.comm
    await sendHeartbeat(alive)
    if (!alive || signal.aborted) return
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, intervalMs)
      signal.addEventListener('abort', done, { once: true })
    })
  }
}
