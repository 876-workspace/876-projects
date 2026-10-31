'use client'

import { useEffect, useState } from 'react'

/**
 * Unix seconds that advance locally once a second while `active`, starting
 * from the server-derived `now`. No requests; idle rows do not tick.
 */
export function useTickingNow(now: number, active: boolean): number {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    setOffset(0)
    if (!active) return
    const started = Date.now()
    const timer = setInterval(
      () => setOffset(Math.floor((Date.now() - started) / 1000)),
      1000
    )
    return () => clearInterval(timer)
  }, [now, active])
  return now + offset
}
