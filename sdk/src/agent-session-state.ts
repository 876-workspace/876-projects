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
  /** When a hook last read this session's identity from the server (ms). */
  inspectedAt?: number
  /** Child 876 sessions keyed by the harness subagent id. */
  children?: Record<string, string>
  /**
   * The Agent tool call that launched each bound child: tool_use_id to the
   * harness subagent id, so a failed hand-back (which names only the tool
   * call) still ends the right child.
   */
  childToolUses?: Record<string, string>
  /**
   * Set while this session delegates (delegate intent, `delegate` tool or a
   * child attaching): hooks fetch notices only until `until` (ms).
   */
  delegating?: { until: number }
  /**
   * The plan rebuilt from incremental task tools (Claude Code TaskCreate /
   * TaskUpdate), which never send the whole list at once.
   */
  tasks?: {
    id: string
    title: string
    status: 'pending' | 'in_progress' | 'done' | 'skipped'
    activeForm?: string
  }[]
  /** When this session last sent its todo list, for the session reminder. */
  todoList?: {
    /** Time (ms) of the last list, or of the first tool use when there is no list yet. */
    at: number
    /** Title of the todo in progress in that list. */
    current?: string
    /** False until a list was sent. */
    sent: boolean
    uses?: number
    native?: boolean
    /** Step the last reminder named; it is not named again while it lasts. */
    remindedFor?: string
    /** Time (ms) of the last reminder that named no step. */
    remindedAt?: number
  }
  /** Plans of sub-agents rebuilt the same way, keyed by the harness subagent id. */
  agentTasks?: Record<string, NonNullable<SessionState['tasks']>>
  /**
   * Agent/Task tool launches seen by PreToolUse and not yet matched to a
   * SubagentStart, oldest first. Holds only the launch description, requested
   * model and agent type, never the prompt.
   */
  launches?: {
    kind?: 'delegate'
    harness?: string
    agentId?: string
    matched?: boolean
    toolUseId: string
    at: number
    description?: string
    subagentType?: string
    model?: string
    effort?: string
  }[]
  /** 876 sessions this hook created for sub-agents; precreated-worker reuse must never adopt these. */
  created?: string[]
  /** The in-progress task's present-tense text per agent key (`_root` for the main session). */
  forms?: Record<string, string>
  /** When (ms) a hook last sent a throttled signal, and its activity kind, keyed by 876 session id. */
  sent?: Record<string, { at: number; kind?: string }>
  /** The fleet digest this session last saw: injected only when its revision moves. */
  fleet?: { revision: string; values: Record<string, string>; checkedAt: number }
  /** Set when a daemon tap owns session bookkeeping so hooks skip duplicate updates. */
  tapped?: { by: 'stream' | 'transcript'; at: number }
}

/** Native session identity exported by the calling harness. */
export function nativeSessionIdFromEnv(env = process.env): string | null {
  return (
    env.CODEX_THREAD_ID ||
    env.CODEX_SESSION_ID ||
    env.CLAUDE_SESSION_ID ||
    env.CLAUDE_CODE_SESSION_ID ||
    env.MUSE_SESSION_ID ||
    null
  )
}

const processAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * A lock is stale when its owner process is gone (a harness kills timed-out
 * hooks before their `finally` runs), or when it is old and has no owner file.
 */
async function lockIsStale(lock: string): Promise<boolean> {
  try {
    const owner = Number.parseInt(
      await readFile(join(lock, 'owner'), 'utf8'),
      10
    )
    if (Number.isInteger(owner) && owner > 0) return !processAlive(owner)
  } catch {
    // No owner file yet: the holder may be between mkdir and writeFile.
  }
  return Date.now() - (await stat(lock)).mtimeMs > 2000
}

/** Serializes hooks and MCP calls for one native session across processes. */
export async function withSessionStateLock<T>(
  homeDir: string,
  nativeId: string,
  work: () => Promise<T>,
  waitMs = 5000
): Promise<T> {
  const dir = sessionsDir(homeDir)
  await mkdir(dir, { recursive: true })
  const lock = join(dir, `${safe(nativeId)}.lock`)
  const deadline = Date.now() + waitMs
  while (true) {
    try {
      await mkdir(lock)
      await writeFile(join(lock, 'owner'), String(process.pid), 'utf8')
      break
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
        Date.now() >= deadline
      )
        throw error
      try {
        if (await lockIsStale(lock))
          await rm(lock, { recursive: true, force: true })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      await setTimeout(25)
    }
  }
  try {
    return await work()
  } finally {
    await rm(lock, { recursive: true, force: true })
  }
}

/**
 * Read-modify-write of one native session's state under its lock. The lock is
 * held only for the file work, never for network calls, so parallel hooks
 * (sub-agents start together) cannot overwrite each other's changes.
 */
export async function updateState(
  homeDir: string,
  nativeId: string,
  base: SessionState,
  change: (state: SessionState) => void
): Promise<SessionState> {
  return withSessionStateLock(homeDir, nativeId, async () => {
    const state = (await readState(homeDir, nativeId)) ?? base
    change(state)
    await writeState(homeDir, nativeId, state)
    return state
  })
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
      await readFile(
        join(sessionsDir(homeDir), `${safe(nativeId)}.json`),
        'utf8'
      )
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
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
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
