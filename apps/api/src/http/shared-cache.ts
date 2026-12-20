import { createHash } from 'node:crypto'

const MEMORY_MAX_ENTRIES = 1000
/** Workers KV rejects an `expirationTtl` under 60 seconds. */
const KV_MIN_TTL_SECONDS = 60

type KvNamespace = {
  get(key: string): Promise<string | null>
  put(
    key: string,
    value: string,
    options: { expirationTtl: number }
  ): Promise<void>
}

type WorkersModule = {
  env?: { SHARED_CACHE?: KvNamespace }
  waitUntil?: (promise: Promise<unknown>) => void
}

/** True inside a Cloudflare Worker, where module memory is per isolate. */
export function onWorkers(): boolean {
  return globalThis.navigator?.userAgent === 'Cloudflare-Workers'
}

/** SHA-256 hex of a secret, for cache keys that must never hold the secret. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/** The `cloudflare:workers` module, or null anywhere but Workers. */
async function workersModule(): Promise<WorkersModule | null> {
  if (!onWorkers()) return null
  try {
    return (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ 'cloudflare:workers'
    )) as WorkersModule
  } catch {
    return null
  }
}

/**
 * Keeps a background task alive past the response on Workers (`waitUntil`).
 * Elsewhere, or without a request context, the task simply runs on its own.
 */
export async function keepAlive(task: Promise<unknown>): Promise<void> {
  try {
    (await workersModule())?.waitUntil?.(task)
  } catch {
    // No request context: the task runs on its own.
  }
}

const memory = new Map<string, { value: unknown; expiresAt: number }>()

/** Drops the in-memory fallback entries (tests). */
export function clearSharedCacheMemory(): void {
  memory.clear()
}

function readMemory<V>(id: string, now: () => number): V | undefined {
  const entry = memory.get(id)
  if (!entry) return undefined
  if (entry.expiresAt <= now()) {
    memory.delete(id)
    return undefined
  }
  return entry.value as V
}

function writeMemory(
  id: string,
  value: unknown,
  ttlMs: number,
  now: () => number
): void {
  memory.delete(id)
  if (memory.size >= MEMORY_MAX_ENTRIES) {
    const at = now()
    for (const [k, entry] of memory) if (entry.expiresAt <= at) memory.delete(k)
  }
  while (memory.size >= MEMORY_MAX_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest === undefined) break
    memory.delete(oldest)
  }
  memory.set(id, { value, expiresAt: now() + ttlMs })
}

/**
 * Reads a JSON answer shared across Worker isolates (the `SHARED_CACHE` KV
 * namespace), after this isolate's own memory. Outside Workers only memory is
 * used.
 *
 * Callers own isolation: the key must name the user or organization and hold
 * a SHA-256 of any bearer token, never the token. The KV key is
 * `<namespace>:<sha256(key)>`. A KV failure reads as a miss.
 */
export async function sharedCacheGet<V>(
  namespace: string,
  key: string,
  now: () => number = Date.now
): Promise<V | undefined> {
  const id = cacheId(namespace, key)
  const local = readMemory<V>(id, now)
  if (local !== undefined) return local
  try {
    const kv = (await workersModule())?.env?.SHARED_CACHE
    if (!kv) return undefined
    const raw = await kv.get(id)
    return raw === null ? undefined : (JSON.parse(raw) as V)
  } catch {
    return undefined
  }
}

/**
 * Stores a successful JSON answer for `ttlMs`. A TTL of zero or less stores
 * nothing. On Workers the answer also goes to KV with a TTL of at least 60 s
 * (KV's minimum); a shorter TTL stays in this isolate's memory only. The KV
 * write never delays the caller and its failure only costs a later miss.
 */
export async function sharedCacheSet(
  namespace: string,
  key: string,
  value: unknown,
  ttlMs: number,
  now: () => number = Date.now
): Promise<void> {
  if (ttlMs <= 0) return
  const id = cacheId(namespace, key)
  writeMemory(id, value, ttlMs, now)
  if (ttlMs < KV_MIN_TTL_SECONDS * 1000) return
  const workers = await workersModule()
  const kv = workers?.env?.SHARED_CACHE
  if (!workers || !kv) return
  const write = (async () => {
    try {
      await kv.put(id, JSON.stringify(value), {
        expirationTtl: Math.max(KV_MIN_TTL_SECONDS, Math.ceil(ttlMs / 1000)),
      })
    } catch {
      // A KV write failure only costs a later miss.
    }
  })()
  try {
    workers.waitUntil?.(write)
  } catch {
    // No request context: the caught promise runs on its own.
  }
}

/**
 * Returns the cached answer for `key`, or runs `load` and stores it for
 * `ttlMs` when `cacheable` accepts it. Failures and denials are not stored.
 */
export async function sharedCached<V>(
  namespace: string,
  key: string,
  ttlMs: number,
  load: () => Promise<V>,
  cacheable: (value: V) => boolean = () => true
): Promise<V> {
  const hit = await sharedCacheGet<V>(namespace, key)
  if (hit !== undefined) return hit
  const value = await load()
  if (cacheable(value)) await sharedCacheSet(namespace, key, value, ttlMs)
  return value
}

function cacheId(namespace: string, key: string): string {
  return `${namespace}:${sha256Hex(key)}`
}
