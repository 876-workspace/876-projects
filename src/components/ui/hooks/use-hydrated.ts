import * as React from 'react'

const subscribe = () => () => undefined

/**
 * False while the server renders and during hydration, true once the client
 * has taken over. Use it to render breakpoint-dependent trees behind CSS until
 * `useIsMobile` can be trusted, so the first paint never flashes the wrong one.
 */
export function useHydrated() {
  return React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}
