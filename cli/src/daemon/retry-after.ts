import { setTimeout as delay } from 'node:timers/promises'

/** Delay subsequent requests after a server overload response. Never replay a mutation. */
export function createRetryAfterFetch(
  fetcher: typeof fetch = globalThis.fetch,
  now = Date.now,
  random = Math.random,
  sleep: (ms: number, signal?: AbortSignal | null) => Promise<unknown> = (
    ms,
    signal
  ) => delay(ms, undefined, { signal: signal ?? undefined })
): typeof fetch {
  let retryAt = 0
  return async (input, init) => {
    const signal =
      init?.signal ?? (input instanceof Request ? input.signal : undefined)
    while (retryAt > now()) {
      await sleep(retryAt - now() + Math.ceil(random() * 1000), signal)
    }
    const response = await fetcher(input, init)
    const header = response.headers.get('retry-after')
    if (response.status === 503 && header !== null) {
      const seconds = Number(header)
      const next = Number.isFinite(seconds)
        ? now() + seconds * 1000
        : Date.parse(header)
      if (Number.isFinite(next)) retryAt = Math.max(retryAt, next)
    }
    return response
  }
}
