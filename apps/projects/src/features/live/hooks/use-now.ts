'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const listeners = new Set<(now: number) => void>()
let timer: ReturnType<typeof setInterval> | undefined
function tick() {
  if (document.hidden) return
  const now = Math.floor(Date.now() / 1000)
  for (const listener of listeners) listener(now)
}

export function useNow(initialNow: number, enabled = true) {
  const [now, setNow] = useState(initialNow)
  const offset = useRef(0)
  useEffect(() => {
    offset.current = initialNow - Math.floor(Date.now() / 1000)
  }, [initialNow])
  useEffect(() => {
    if (!enabled) return
    const listener = (clientNow: number) => setNow(clientNow + offset.current)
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
    offset.current = serverNow - Math.floor(Date.now() / 1000)
    setNow(serverNow)
  }, [])
  return [now, setServerNow] as const
}
