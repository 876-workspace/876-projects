import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export type ObserverRecipe = {
  command: string
  args: string[]
  env: Record<string, string | undefined>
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
        env: { ...process.env, ...this.recipe.env },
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
          await writeFile(pidFile, String(pid))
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
      const pid = Number.parseInt(await readFile(path, 'utf8'), 10)
      if (Number.isSafeInteger(pid) && pid > 1) {
        try {
          process.kill(pid, 0)
          process.kill(pid, 'SIGTERM')
          swept.push(entry)
        } catch {
          // Not running; fall through to unlink.
        }
      }
      await rm(path, { force: true })
    } catch {
      // Best-effort sweep.
    }
  }
  return swept
}
