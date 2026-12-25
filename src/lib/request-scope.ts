import 'server-only'

import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external'
import { cache } from 'react'

/**
 * Runs `load` once per request, in a page render and in a route handler.
 * React's `cache()` alone holds nothing in route handlers. The answer is kept
 * under Next's per-request store, so no other request can reach it, pending or
 * settled, and it goes when the request does.
 */
export function oncePerRequest<T>(load: () => Promise<T>): () => Promise<T> {
  const answers = new WeakMap<object, Promise<T>>()
  return cache(() => {
    const request = workAsyncStorage.getStore()
    if (!request) return load()
    const known = answers.get(request)
    if (known) return known
    const answer = load()
    answers.set(request, answer)
    return answer
  })
}
