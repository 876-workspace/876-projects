'use client'

import { useEffect, useState } from 'react'

/**
 * Unix seconds that advance locally once a second while `active`, starting
 * from the server-derived `now`. No requests; idle rows do not tick.
 */
export function useTickingNow(now: number, active: boolean): number {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    if (!active) return
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return
    const started = Date.now()
    const timer = setInterval(
      () => setOffset(Math.floor((Date.now() - started) / 1000)),
      1000
    )
    return () => {
      clearInterval(timer)
      // The next `now` already holds the seconds counted here.
      setOffset(0)
    }
  }, [now, active])
  return now + offset
}
