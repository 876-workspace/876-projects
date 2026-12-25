import { useSyncExternalStore } from 'react'
import { vi } from 'vitest'

/**
 * An address bar for tests of lists that keep their view in the URL:
 *
 * ```ts
 * vi.mock('next/navigation', async () =>
 *   (await import('@/test/navigation')).navigationModule
 * )
 * ```
 */
let url = new URL('https://projects.test/')
const listeners = new Set<() => void>()

export const address = {
  get href() {
    return `${url.pathname}${url.search}`
  },
  get search() {
    return url.searchParams
  },
  go(href: string) {
    url = new URL(href, url)
    for (const listener of listeners) listener()
  },
}

export const router = {
  push: vi.fn((href: string) => address.go(href)),
  replace: vi.fn((href: string) => address.go(href)),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const useUrl = () => useSyncExternalStore(subscribe, () => url)

export const navigationModule = {
  useRouter: () => router,
  usePathname: () => useUrl().pathname,
  useSearchParams: () => useUrl().searchParams,
  useSelectedLayoutSegments: () => [],
  useSelectedLayoutSegment: () => null,
  notFound: () => {
    throw new Error('Not found')
  },
}
