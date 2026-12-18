import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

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

import {
  clearSharedSessionMemory,
  cookieCacheKey,
  readSharedSession,
  writeSharedSession,
} from './shared-session-cache'

function installKv() {
  const store = new Map<string, string>()
  const puts: Array<{ key: string; ttl: number }> = []
  vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' })
  workers.env.SHARED_CACHE = {
    async get(key: string) {
      return store.get(key) ?? null
    },
    async put(key: string, body: string, o: { expirationTtl: number }) {
      puts.push({ key, ttl: o.expirationTtl })
      store.set(key, body)
    },
  }
  return { store, puts }
}

beforeEach(() => {
  clearSharedSessionMemory()
  workers.env.SHARED_CACHE = undefined
  workers.waitUntil = undefined
})
afterEach(() => vi.unstubAllGlobals())

describe('shared session cache on Workers KV', () => {
  it('hits from another isolate and keys by hash only', async () => {
    const { store } = installKv()
    const key = cookieCacheKey('sid=secret')
    expect(await readSharedSession(key)).toBeUndefined()
    await writeSharedSession(key, { id: 'u1' }, 120_000)
    clearSharedSessionMemory()
    expect(await readSharedSession(key)).toEqual({ id: 'u1' })
    for (const k of store.keys()) {
      expect(k).toMatch(/^web-session:[0-9a-f]{64}$/)
      expect(k).not.toContain('secret')
    }
  })

  it('floors the KV TTL at 60 s; shorter TTLs stay in memory', async () => {
    const { puts } = installKv()
    await writeSharedSession('short', 'a', 30_000)
    expect(puts).toHaveLength(0)
    expect(await readSharedSession('short')).toBe('a')
    await writeSharedSession('long', 'b', 90_000)
    expect(puts.map((p) => p.ttl)).toEqual([90])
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
      writeSharedSession('k', 'v', 120_000)
    ).resolves.toBeUndefined()
    clearSharedSessionMemory()
    expect(await readSharedSession('k')).toBeUndefined()
  })

  it('uses waitUntil for the write when a request context exists', async () => {
    installKv()
    const pending: Promise<unknown>[] = []
    workers.waitUntil = (p) => pending.push(p)
    await writeSharedSession('k', 'v', 60_000)
    expect(pending).toHaveLength(1)
    await Promise.all(pending)
  })
})

describe('shared session cache outside Workers', () => {
  it('uses memory with TTL expiry', async () => {
    let now = 1000
    await writeSharedSession('k', 'v', 5000, () => now)
    expect(await readSharedSession('k', () => now)).toBe('v')
    now += 5000
    expect(await readSharedSession('k', () => now)).toBeUndefined()
  })
})
