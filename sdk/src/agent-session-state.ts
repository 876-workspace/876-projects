import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'

export interface SessionState {
  organizationId?: string
  sessionId?: string
  harness: string
  model?: string
  effort?: string
  version?: string
  titled?: boolean
  role?: string
  parentNativeId?: string
  /** Child 876 sessions keyed by the harness subagent id. */
  children?: Record<string, string>
  /**
   * The plan rebuilt from incremental task tools (Claude Code TaskCreate /
   * TaskUpdate), which never send the whole list at once.
   */
  tasks?: { id: string; title: string; status: 'pending' | 'in_progress' | 'done' | 'skipped' }[]
}

/** Serializes hooks and MCP calls for one native session across processes. */
export async function withSessionStateLock<T>(homeDir: string, nativeId: string, work: () => Promise<T>): Promise<T> {
  const dir = sessionsDir(homeDir)
  await mkdir(dir, { recursive: true })
  const lock = join(dir, `${safe(nativeId)}.lock`)
  const deadline = Date.now() + 5000
  while (true) {
    try {
      await mkdir(lock)
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || Date.now() >= deadline) throw error
      // Recover after a harness kills a timed-out hook before its finally runs.
      try {
        if (Date.now() - (await stat(lock)).mtimeMs > 30_000) await rm(lock, { recursive: true, force: true })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      await setTimeout(25)
    }
  }
  try { return await work() } finally { await rm(lock, { recursive: true, force: true }) }
}

export function sessionsDir(homeDir: string): string {
  return join(homeDir, '.876', 'sessions')
}

const safe = (id: string) => encodeURIComponent(id)

export async function readState(
  homeDir: string,
  nativeId: string
): Promise<SessionState | null> {
  try {
    const v: unknown = JSON.parse(
      await readFile(join(sessionsDir(homeDir), `${safe(nativeId)}.json`), 'utf8')
    )
    return typeof v === 'object' && v !== null ? (v as SessionState) : null
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function writeState(
  homeDir: string,
  nativeId: string,
  state: SessionState
): Promise<void> {
  const dir = sessionsDir(homeDir)
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${safe(nativeId)}.json`)
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, `${JSON.stringify(state)}\n`, 'utf8')
  await rename(tmp, file)
}

export async function removeState(
  homeDir: string,
  nativeId: string
): Promise<void> {
  await rm(join(sessionsDir(homeDir), `${safe(nativeId)}.json`), {
    force: true,
  })
}
