'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}
const browserZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
const serverZone = () => undefined

/**
 * The viewer's time zone, or undefined during the server render and the first
 * client render, so both render the same text (UTC, labelled) and the page
 * then switches to local times without a hydration mismatch.
 */
export function useViewerTimeZone(): string | undefined {
  return useSyncExternalStore(subscribe, browserZone, serverZone)
}
