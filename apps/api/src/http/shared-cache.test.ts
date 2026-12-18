import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearSharedCacheMemory,
  sha256Hex,
  sharedCacheGet,
  sharedCacheSet,
  sharedCached,
} from './shared-cache.js'

const workers = vi.hoisted(() => ({
  env: {} as { SHARED_CACHE?: unknown },
  waitUntil: undefined as undefined | ((p: Promise<unknown>) => void),
}))
vi.mock('cloudflare:workers', () => ({
  env: workers.env,
  waitUntil: (p: Promise<unknown>) => {
    if (!workers.waitUntil) throw new Error('no request context')
    workers.waitUntil(p)
  },
}))

type Stored = { body: string; ttl: number }

function installKv() {
  const store = new Map<string, Stored>()
  const puts: Array<{ key: string; ttl: number }> = []
  vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' })
  workers.env.SHARED_CACHE = {
    async get(key: string) {
      return store.get(key)?.body ?? null
    },
    async put(key: string, body: string, o: { expirationTtl: number }) {
      puts.push({ key, ttl: o.expirationTtl })
      store.set(key, { body, ttl: o.expirationTtl })
    },
  }
  return { store, puts }
}

beforeEach(() => {
  clearSharedCacheMemory()
  workers.env.SHARED_CACHE = undefined
  workers.waitUntil = undefined
})
afterEach(() => vi.unstubAllGlobals())

describe('shared cache on Workers KV', () => {
  it('misses, then hits from another isolate', async () => {
    installKv()
    expect(await sharedCacheGet('ns', 'k')).toBeUndefined()
    await sharedCacheSet('ns', 'k', { n: 1 }, 60_000)
    clearSharedCacheMemory() // a different isolate has no memory
    expect(await sharedCacheGet('ns', 'k')).toEqual({ n: 1 })
  })

  it('floors the KV TTL at 60 s and keeps shorter TTLs in memory only', async () => {
    const { puts } = installKv()
    await sharedCacheSet('ns', 'short', 'a', 30_000)
    expect(puts).toHaveLength(0)
    expect(await sharedCacheGet('ns', 'short')).toBe('a')
    await sharedCacheSet('ns', 'exact', 'b', 60_000)
    await sharedCacheSet('ns', 'long', 'c', 300_000)
    expect(puts.map((p) => p.ttl)).toEqual([60, 300])
  })

  it('keys by namespace and hash and never holds the secret', async () => {
    const { store } = installKv()
    const alice = JSON.stringify(['alice', sha256Hex('token-a')])
    const bob = JSON.stringify(['bob', sha256Hex('token-b')])
    await sharedCacheSet('ns', alice, 'a', 60_000)
    clearSharedCacheMemory()
    expect(await sharedCacheGet('ns', bob)).toBeUndefined()
    for (const key of store.keys()) expect(key).toMatch(/^ns:[0-9a-f]{64}$/)
  })

  it('reads a KV failure as a miss and never fails a write', async () => {
    installKv()
    workers.env.SHARED_CACHE = {
      get: async () => {
        throw new Error('boom')
      },
      put: async () => {
        throw new Error('boom')
      },
    }
    await expect(
      sharedCacheSet('ns', 'k', 'v', 120_000)
    ).resolves.toBeUndefined()
    clearSharedCacheMemory()
    expect(await sharedCacheGet('ns', 'k')).toBeUndefined()
  })

  it('hands the write to waitUntil when there is a request context', async () => {
    installKv()
    const pending: Promise<unknown>[] = []
    workers.waitUntil = (p) => pending.push(p)
    await sharedCacheSet('ns', 'k', 'v', 60_000)
    expect(pending).toHaveLength(1)
    await Promise.all(pending)
  })

  it('stores only answers the caller accepts', async () => {
    installKv()
    const load = vi.fn(async () => ({ data: null, error: { code: 'x' } }))
    const ok = (v: { error: unknown }) => !v.error
    await sharedCached('ns', 'k', 60_000, load, ok)
    await sharedCached('ns', 'k', 60_000, load, ok)
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('shared cache outside Workers', () => {
  it('falls back to memory with TTL expiry', async () => {
    let now = 1000
    await sharedCacheSet('ns', 'k', 'v', 5000, () => now)
    expect(await sharedCacheGet('ns', 'k', () => now)).toBe('v')
    expect(await sharedCacheGet('ns', 'other', () => now)).toBeUndefined()
    now += 5000
    expect(await sharedCacheGet('ns', 'k', () => now)).toBeUndefined()
  })

  it('works on Workers without the binding', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' })
    await sharedCacheSet('ns', 'k', 'v', 120_000)
    expect(await sharedCacheGet('ns', 'k')).toBe('v')
  })

  it('serves a repeat load from the cache', async () => {
    const load = vi.fn(async () => 'answer')
    expect(await sharedCached('ns', 'k', 60_000, load)).toBe('answer')
    expect(await sharedCached('ns', 'k', 60_000, load)).toBe('answer')
    expect(load).toHaveBeenCalledTimes(1)
  })
})
