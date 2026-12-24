import { createHash } from 'node:crypto'
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { withSessionStateLock } from '@876/projects/agent-session-state'

/**
 * A small on-disk cache shared by every 876 process on this machine (hooks, MCP
 * servers, the daemon). Processes that miss at the same moment make one read:
 * the first holds a lock while it reads and the others wait for its answer.
 *
 * Files are written by rename, so a killed process leaves either the old entry
 * or the new one, and the lock of a dead process is taken over.
 */
export type CachedReadOptions<T> = {
  homeDir: string
  name: string
  /** How long an entry is fresh, in ms; may depend on what was read. */
  ttlMs: number | ((value: T) => number)
  /** Gets the expired value, so a conditional read can answer with it. */
  read: (previous: T | undefined) => Promise<T>
  now?: () => number
  /** After a failed read, how long others do not try again. */
  failureTtlMs?: number
  /** Longest a caller waits for another process's read. */
  waitMs?: number
}

type Entry<T> = { at?: number; value?: T; failedAt?: number }

export const CACHE_FAILURE_TTL_MS = 10_000
const DEFAULT_WAIT_MS = 4_000

export class CachedReadUnavailableError extends Error {
  constructor() {
    super('The last read failed a moment ago; not asking again yet.')
    this.name = 'CachedReadUnavailableError'
  }
}

const digest = (name: string) =>
  createHash('sha256').update(name).digest('hex').slice(0, 32)
const cacheDir = (homeDir: string) => join(homeDir, '.876', 'cache')
const cacheFile = (homeDir: string, name: string) =>
  join(cacheDir(homeDir), `${digest(name)}.json`)
const lockName = (name: string) => `cache.${digest(name)}`

async function load<T>(file: string): Promise<Entry<T>> {
  try {
    const raw: unknown = JSON.parse(await readFile(file, 'utf8'))
    return typeof raw === 'object' && raw !== null ? (raw as Entry<T>) : {}
  } catch {
    return {}
  }
}

async function store<T>(
  homeDir: string,
  name: string,
  entry: Entry<T>
): Promise<void> {
  const file = cacheFile(homeDir, name)
  await mkdir(cacheDir(homeDir), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await writeFile(tmp, JSON.stringify(entry), { mode: 0o600 })
  await rename(tmp, file)
}

function fresh<T>(
  entry: Entry<T>,
  ttlMs: CachedReadOptions<T>['ttlMs'],
  now: number
): entry is { at: number; value: T } {
  if (entry.value === undefined || entry.at === undefined) return false
  const ttl = typeof ttlMs === 'function' ? ttlMs(entry.value) : ttlMs
  return now - entry.at < ttl
}

/** One try for the lock; long enough to take over a dead holder's. */
const LOCK_TRY_MS = 1
const WAIT_STEP_MS = 25

/**
 * Returns the cached value, reading it at most once across processes. When the
 * read fails (offline), an expired value is returned if there is one.
 *
 * Callers that miss while another reads watch the entry rather than queue for
 * the lock, so fifty of them are all answered as soon as the one read lands.
 */
export async function cachedRead<T>(options: CachedReadOptions<T>): Promise<T> {
  const now = options.now ?? Date.now
  const file = cacheFile(options.homeDir, options.name)
  const failureTtl = options.failureTtlMs ?? CACHE_FAILURE_TTL_MS
  // The wait is measured on the monotonic clock: it is real time spent.
  const deadline = performance.now() + (options.waitMs ?? DEFAULT_WAIT_MS)

  /** The answer an entry already gives, or undefined when someone must read. */
  const answer = (entry: Entry<T>): { value: T } | undefined => {
    if (fresh(entry, options.ttlMs, now())) return { value: entry.value }
    if (entry.failedAt === undefined || now() - entry.failedAt >= failureTtl)
      return undefined
    if (entry.value !== undefined) return { value: entry.value }
    throw new CachedReadUnavailableError()
  }
  const refresh = async (): Promise<T> => {
    const entry = await load<T>(file)
    const known = answer(entry)
    if (known) return known.value
    try {
      const value = await options.read(entry.value)
      await store(options.homeDir, options.name, { at: now(), value })
      return value
    } catch (error) {
      await store(options.homeDir, options.name, {
        ...entry,
        failedAt: now(),
      }).catch(() => undefined)
      if (entry.value !== undefined) return entry.value
      throw error
    }
  }

  while (true) {
    const entry = await load<T>(file)
    const known = answer(entry)
    if (known) return known.value
    let holding = false
    try {
      return await withSessionStateLock(
        options.homeDir,
        lockName(options.name),
        () => {
          holding = true
          return refresh()
        },
        LOCK_TRY_MS
      )
    } catch (error) {
      if (holding || (error as NodeJS.ErrnoException).code !== 'EEXIST')
        throw error
      if (performance.now() >= deadline) {
        // The holder is still reading: an old answer beats none.
        if (entry.value !== undefined) return entry.value
        throw error
      }
      await sleep(WAIT_STEP_MS)
    }
  }
}

/** Records what this process just learned, for every other process. */
export async function writeCached<T>(
  homeDir: string,
  name: string,
  value: T,
  now = Date.now()
): Promise<void> {
  await withSessionStateLock(homeDir, lockName(name), () =>
    store(homeDir, name, { at: now, value })
  )
}

/** Forgets an entry; call before changing what it describes. */
export async function dropCached(homeDir: string, name: string): Promise<void> {
  await withSessionStateLock(homeDir, lockName(name), () =>
    rm(cacheFile(homeDir, name), { force: true })
  )
}

/** Removes entries (and a killed writer's temporary files) not written for this long. */
export async function pruneCached(
  homeDir: string,
  maxAgeMs: number,
  now = Date.now()
): Promise<void> {
  const dir = cacheDir(homeDir)
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const file = join(dir, name)
    const info = await stat(file).catch(() => null)
    if (info && now - info.mtimeMs >= maxAgeMs) await rm(file, { force: true })
  }
}
