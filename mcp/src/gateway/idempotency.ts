import { createHash } from 'node:crypto'
import type { CallToolResult } from '@modelcontextprotocol/server'

const MAX_ENTRIES = 500
const TTL_MS = 60 * 60 * 1000

/**
 * An in-process LRU of results by idempotency key. It lives in this MCP
 * process only: a restart, or a second MCP process, does not see earlier
 * keys, so a retry across processes can write twice. Server-side
 * idempotency would need an API change.
 */
export function createIdempotencyStore(now: () => number = Date.now) {
  const entries = new Map<string, { at: number; result: CallToolResult }>()
  return {
    /** The key for one call: the caller's key, the operation and a hash of the items. */
    keyFor(
      idempotencyKey: string,
      resource: string,
      action: string,
      items: unknown
    ): string {
      const hash = createHash('sha256')
        .update(JSON.stringify(items ?? null))
        .digest('hex')
      return `${idempotencyKey}\n${resource}\n${action}\n${hash}`
    },
    get(key: string): CallToolResult | undefined {
      const entry = entries.get(key)
      if (!entry) return undefined
      if (now() - entry.at >= TTL_MS) {
        entries.delete(key)
        return undefined
      }
      // Most recently used goes last.
      entries.delete(key)
      entries.set(key, entry)
      return entry.result
    },
    set(key: string, result: CallToolResult): void {
      entries.delete(key)
      entries.set(key, { at: now(), result })
      while (entries.size > MAX_ENTRIES)
        entries.delete(entries.keys().next().value as string)
    },
    get size() {
      return entries.size
    },
  }
}

export type IdempotencyStore = ReturnType<typeof createIdempotencyStore>

/** The store the registered gateway tools share in this process. */
export const processIdempotencyStore: IdempotencyStore =
  createIdempotencyStore()
