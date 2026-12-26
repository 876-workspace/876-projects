'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

const STALE_AFTER_MS = 5 * 60_000

/**
 * Reloads Home on a return to it, once its data is older than five minutes.
 * `initialNow` is when the server read that data; a new value restarts the age.
 */
export function useHomeReload(initialNow: number | null) {
  const router = useRouter()
  // Browser time, so a server clock that differs does not change the age.
  const freshSince = useRef(0)

  useEffect(() => {
    freshSince.current = Date.now()
  }, [initialNow])

  useEffect(() => {
    const onReturn = () => {
      if (document.hidden) return
      if (Date.now() - freshSince.current <= STALE_AFTER_MS) return
      // Starting a reload restarts the age too: focus and visibility arrive
      // together, and a reload that brings no new data must not repeat at once.
      freshSince.current = Date.now()
      router.refresh()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [router])
}

export function HomeReload({ initialNow }: { initialNow: number | null }) {
  useHomeReload(initialNow)
  return null
}
