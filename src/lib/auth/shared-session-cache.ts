import 'server-only'

import { createHash } from 'node:crypto'

const NAMESPACE = 'web-session'
const MAX_MEMORY_ENTRIES = 200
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

const memory = new Map<string, { value: unknown; expiresAt: number }>()

function onWorkers(): boolean {
  return globalThis.navigator?.userAgent === 'Cloudflare-Workers'
}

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

/** SHA-256 hex of the Cookie header: the key never holds the credential. */
export function cookieCacheKey(cookieHeader: string): string {
  return createHash('sha256').update(cookieHeader, 'utf8').digest('hex')
}

const idFor = (key: string) => `${NAMESPACE}:${key}`

/**
 * The web app's own copy of the API's shared cache, kept to one purpose: the
 * browser-session answer shared across Worker isolates (the `SHARED_CACHE` KV
 * namespace) after this isolate's memory. `apps/api` is a separate package, so
 * it cannot be imported here. A KV failure reads as a miss.
 */
export async function readSharedSession<V>(
  key: string,
  now: () => number = Date.now
): Promise<V | undefined> {
  const entry = memory.get(key)
  if (entry) {
    if (entry.expiresAt > now()) return entry.value as V
    memory.delete(key)
  }
  try {
    const kv = (await workersModule())?.env?.SHARED_CACHE
    if (!kv) return undefined
    const raw = await kv.get(idFor(key))
    return raw === null ? undefined : (JSON.parse(raw) as V)
  } catch {
    return undefined
  }
}

/**
 * Stores a successful session answer; denials and outages are never stored.
 * KV gets a TTL of at least 60 s; a shorter TTL stays in memory only. The KV
 * write never delays the caller.
 */
export async function writeSharedSession(
  key: string,
  value: unknown,
  ttlMs: number,
  now: () => number = Date.now
): Promise<void> {
  if (ttlMs <= 0) return
  memory.delete(key)
  while (memory.size >= MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value
    if (oldest === undefined) break
    memory.delete(oldest)
  }
  memory.set(key, { value, expiresAt: now() + ttlMs })
  if (ttlMs < KV_MIN_TTL_SECONDS * 1000) return
  const workers = await workersModule()
  const kv = workers?.env?.SHARED_CACHE
  if (!workers || !kv) return
  const write = (async () => {
    try {
      await kv.put(idFor(key), JSON.stringify(value), {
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

export function clearSharedSessionMemory(): void {
  memory.clear()
}
