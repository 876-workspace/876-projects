import { AsyncLocalStorage } from 'node:async_hooks'

const requests = new AsyncLocalStorage<Map<string, Promise<unknown>>>()

export function withRequestMemo<T>(work: () => T): T {
  return requests.run(new Map(), work)
}

/** Share pending reads only within the current request, including parallel callers. */
export function memoizeRequest<T>(
  key: string,
  load: () => Promise<T>
): Promise<T> {
  const entries = requests.getStore()
  if (!entries) return load()
  const existing = entries.get(key)
  if (existing) return existing as Promise<T>
  const pending = load().catch((error: unknown) => {
    if (entries.get(key) === pending) entries.delete(key)
    throw error
  })
  entries.set(key, pending)
  return pending
}

export function invalidateRequestMemo(): void {
  requests.getStore()?.clear()
}
