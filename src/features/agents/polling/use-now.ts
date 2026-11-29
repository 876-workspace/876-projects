'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const listeners = new Set<(now: number) => void>()
let timer: ReturnType<typeof setInterval> | undefined
function tick() {
  if (document.hidden) return
  const now = Math.floor(Date.now() / 1000)
  for (const listener of listeners) listener(now)
}

export function useNow(initialNow: number | null, enabled = true) {
  const [now, setNow] = useState(() =>
    initialNow && initialNow > 0 ? initialNow : Math.floor(Date.now() / 1000)
  )
  const [initialClock] = useState(() => ({
    serverNow: now,
    observedClientMs: Date.now(),
  }))
  const clock = useRef(initialClock)
  useEffect(() => {
    if (initialNow !== null && initialNow > 0) {
      clock.current = { serverNow: initialNow, observedClientMs: Date.now() }
    }
  }, [initialNow])
  useEffect(() => {
    if (!enabled) return
    const listener = () =>
      setNow(
        clock.current.serverNow +
          Math.floor((Date.now() - clock.current.observedClientMs) / 1000)
      )
    listeners.add(listener)
    if (!timer) {
      timer = setInterval(tick, 1000)
      document.addEventListener('visibilitychange', tick)
    }
    return () => {
      listeners.delete(listener)
      if (!listeners.size) {
        clearInterval(timer)
        timer = undefined
        document.removeEventListener('visibilitychange', tick)
      }
    }
  }, [enabled])
  const setServerNow = useCallback((serverNow: number) => {
    clock.current = { serverNow, observedClientMs: Date.now() }
    setNow(serverNow)
  }, [])
  return [now, setServerNow] as const
}
